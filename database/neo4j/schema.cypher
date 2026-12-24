CREATE CONSTRAINT booking_city_id_unique IF NOT EXISTS
FOR (c:City) REQUIRE c.id IS UNIQUE;

CREATE CONSTRAINT booking_city_country_name_unique IF NOT EXISTS
FOR (c:City) REQUIRE (c.countryCode, c.nameKey) IS UNIQUE;

CREATE CONSTRAINT booking_amenity_id_unique IF NOT EXISTS
FOR (a:Amenity) REQUIRE a.id IS UNIQUE;

CREATE CONSTRAINT booking_amenity_name_unique IF NOT EXISTS
FOR (a:Amenity) REQUIRE a.nameKey IS UNIQUE;

CREATE CONSTRAINT booking_attraction_category_id_unique IF NOT EXISTS
FOR (c:AttractionCategory) REQUIRE c.id IS UNIQUE;

CREATE CONSTRAINT booking_attraction_id_unique IF NOT EXISTS
FOR (a:Attraction) REQUIRE a.id IS UNIQUE;

CREATE CONSTRAINT booking_accommodation_id_unique IF NOT EXISTS
FOR (a:Accommodation) REQUIRE a.id IS UNIQUE;

CREATE CONSTRAINT category_name_unique IF NOT EXISTS
FOR (c:AttractionCategory) REQUIRE c.nameKey IS UNIQUE;

CREATE CONSTRAINT attraction_place_unique IF NOT EXISTS
FOR (a:Attraction) REQUIRE a.placeKey IS UNIQUE;
