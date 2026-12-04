-- Brands shown in the Brand dropdown of each quotation tab, managed from Pricing Management > Brands.
CREATE TABLE IF NOT EXISTS device_brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section, name)
);

ALTER TABLE device_brands ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone signed in can read brands" ON device_brands;
CREATE POLICY "Anyone signed in can read brands"
  ON device_brands FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage brands" ON device_brands;
CREATE POLICY "Admins manage brands"
  ON device_brands FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'));

-- the lists the app had until now (plus Avatto / Moes / Hazer, and Tuya / Hikvision / Dahua for intercom)
INSERT INTO device_brands (section, name, sort_order) VALUES
  ('switches', 'Aqara', 10),
  ('switches', 'Sonoff', 20),
  ('switches', 'Tuya', 30),
  ('switches', 'Shelly', 40),
  ('switches', 'Xiaomi', 50),
  ('switches', 'TP-Link', 60),
  ('switches', 'Philips Hue', 70),
  ('switches', 'Legrand', 80),
  ('switches', 'Schneider Electric', 90),
  ('switches', 'Avatto', 100),
  ('switches', 'Moes', 110),
  ('switches', 'Hazer', 120),
  ('switches', 'Other', 130),
  ('sensors', 'Aqara', 10),
  ('sensors', 'Sonoff', 20),
  ('sensors', 'Tuya', 30),
  ('sensors', 'Xiaomi', 40),
  ('sensors', 'Shelly', 50),
  ('sensors', 'Fibaro', 60),
  ('sensors', 'Neo Coolcam', 70),
  ('sensors', 'Avatto', 80),
  ('sensors', 'Moes', 90),
  ('sensors', 'Hazer', 100),
  ('sensors', 'Other', 110),
  ('shading', 'Aqara', 10),
  ('shading', 'Tuya', 20),
  ('shading', 'Sonoff', 30),
  ('shading', 'Xiaomi', 40),
  ('shading', 'Zemismart', 50),
  ('shading', 'Dooya', 60),
  ('shading', 'Shelly', 70),
  ('shading', 'Avatto', 80),
  ('shading', 'Moes', 90),
  ('shading', 'Hazer', 100),
  ('shading', 'Other', 110),
  ('smart-plugs', 'Aqara', 10),
  ('smart-plugs', 'Sonoff', 20),
  ('smart-plugs', 'Tuya', 30),
  ('smart-plugs', 'TP-Link Kasa', 40),
  ('smart-plugs', 'Xiaomi', 50),
  ('smart-plugs', 'Shelly', 60),
  ('smart-plugs', 'Meross', 70),
  ('smart-plugs', 'Gosund', 80),
  ('smart-plugs', 'Avatto', 90),
  ('smart-plugs', 'Moes', 100),
  ('smart-plugs', 'Hazer', 110),
  ('smart-plugs', 'Other', 120),
  ('intercom', 'Tuya', 10),
  ('intercom', 'Hikvision', 20),
  ('intercom', 'Dahua', 30)
ON CONFLICT (section, name) DO NOTHING;
