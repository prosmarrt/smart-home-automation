-- The brand is part of a price row's identity: a Tenda 8-port PoE switch and a TP-Link 8-port PoE switch are two
-- products with two prices, not one row that keeps being overwritten. This constraint never included the brand, so
-- two rows that differ only in brand could not exist side by side.
--
-- The app matches a price row itself (devicePricesApi.upsert, by category + configuration + brand), and the list can
-- already hold duplicate configurations from older uploads, so the constraint is dropped rather than rebuilt: rebuilding
-- it would fail on those rows. Dropping it changes no data.
ALTER TABLE device_prices DROP CONSTRAINT IF EXISTS device_prices_unique_config;
