import {
  BadRequestException,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';

interface ErrorPayload {
  code?: string;
  message?: string | string[];
  fields?: Record<string, string[]>;
}

function collectFieldErrors(
  errors: ValidationError[],
  fields: Map<string, string[]>,
  parent = '',
): void {
  for (const error of errors) {
    const path = [parent, error.property].filter(Boolean).join('.');

    if (error.constraints) {
      fields.set(path || 'body', Object.values(error.constraints));
    }

    collectFieldErrors(error.children ?? [], fields, path);
  }
}

export function createValidationException(
  errors: ValidationError[],
): BadRequestException {
  const fields = new Map<string, string[]>();
  collectFieldErrors(errors, fields);

  return new BadRequestException({
    code: 'VALIDATION_ERROR',
    message: 'Zahtev sadrži neispravna polja.',
    fields: Object.fromEntries(fields),
  });
}

function getStatus(exception: unknown): number {
  if (exception instanceof HttpException) {
    return exception.getStatus();
  }

  if (
    typeof exception === 'object' &&
    exception !== null &&
    'statusCode' in exception
  ) {
    const status = exception.statusCode;

    if (
      typeof status === 'number' &&
      Number.isInteger(status) &&
      status >= 400 &&
      status < 600
    ) {
      return status;
    }
  }

  return HttpStatus.INTERNAL_SERVER_ERROR;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = getStatus(exception);
    const requestId = randomUUID();
    const body =
      exception instanceof HttpException ? exception.getResponse() : {};
    const payload: ErrorPayload =
      typeof body === 'string' ? { message: body } : (body as ErrorPayload);

    let message = 'Zahtev nije mogao da se obradi.';

    if (status >= 500) {
      message = 'Došlo je do greške na serveru.';
      this.logger.error(
        `${status} requestId=${requestId}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else if (typeof payload.message === 'string') {
      message = payload.message;
    } else if (Array.isArray(payload.message)) {
      message = payload.message.join(' ');
    }

    if (response.headersSent) {
      response.end();
      return;
    }

    response.setHeader('X-Request-Id', requestId);
    response.status(status).json({
      code: payload.code ?? HttpStatus[status] ?? 'HTTP_ERROR',
      message,
      requestId,
      ...(status < 500 && payload.fields ? { fields: payload.fields } : {}),
    });
  }
}
