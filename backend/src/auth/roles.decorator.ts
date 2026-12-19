import { Reflector } from '@nestjs/core';
import type { Role } from '../common/contracts';

export const Roles = Reflector.createDecorator<Role[]>();
