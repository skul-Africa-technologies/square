ALTER TABLE chat.messages
  ADD COLUMN IF NOT EXISTS card_icon text;

UPDATE chat.messages
SET card_icon = CASE
  WHEN card_art = 'welcome' THEN 'lucide:PartyPopper'
  WHEN card_art = 'event' THEN 'lucide:CalendarDays'
  WHEN card_art = 'update' THEN 'lucide:Laptop'
  WHEN card_art = 'announcement' THEN 'lucide:Megaphone'
  WHEN card_art = 'code' THEN 'lucide:Code'
  WHEN card_art = 'alert' THEN 'lucide:Flame'
  WHEN card_art = 'hero' THEN 'lucide:Megaphone'
  WHEN card_tone = 'red' THEN 'lucide:TriangleAlert'
  ELSE 'lucide:Megaphone'
END
WHERE kind = 'card' AND card_icon IS NULL;
