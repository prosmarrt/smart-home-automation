-- Which quotation section (tab) a product from the price sheet belongs to.
-- Only used for products that are not built into the app (category custom_device): the "Section" column of the
-- price sheet. Values are the tab keys of the Device Management screen, e.g. 'access-control', 'sensors', 'custom'.
ALTER TABLE device_prices ADD COLUMN IF NOT EXISTS section text;
