PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  occupation TEXT,
  company TEXT,
  city TEXT NOT NULL,
  neighborhood TEXT,
  bio TEXT,
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS user_interests (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interest_id TEXT NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, interest_id)
);

CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('community', 'circle')),
  city TEXT NOT NULL,
  neighborhood TEXT,
  owner_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS community_members (
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL CHECK (category IN (
    'dinner', 'sports', 'gaming', 'workshop', 'music', 'fitness', 'outdoor', 'cultural', 'food', 'local'
  )),
  city TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  venue_name TEXT,
  travel_minutes INTEGER NOT NULL DEFAULT 20 CHECK (travel_minutes >= 0),
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  price_inr INTEGER NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  host_id TEXT NOT NULL REFERENCES users(id),
  community_id TEXT REFERENCES communities(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_members (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'waitlisted', 'cancelled')),
  attended INTEGER CHECK (attended IS NULL OR attended IN (0, 1)),
  checked_in_at TEXT,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS intents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  social_goal TEXT NOT NULL CHECK (social_goal IN (
    'meet_new_people', 'find_something', 'go_out_tonight',
    'activity_partners', 'regular_group', 'try_something_new', 'join_community'
  )),
  budget_inr INTEGER CHECK (budget_inr IS NULL OR budget_inr >= 0),
  city TEXT NOT NULL,
  neighborhood TEXT,
  category TEXT,
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'planned', 'expired')),
  planned_event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_reviews (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_rating INTEGER NOT NULL CHECK (host_rating BETWEEN 1 AND 5),
  experience_rating INTEGER NOT NULL CHECK (experience_rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS meet_again (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, from_user_id, to_user_id),
  CHECK (from_user_id <> to_user_id)
);

CREATE TABLE IF NOT EXISTS connections (
  id TEXT PRIMARY KEY,
  user_low TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  repeat_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_interaction_at TEXT NOT NULL,
  UNIQUE (user_low, user_high),
  CHECK (user_low < user_high)
);

CREATE TABLE IF NOT EXISTS connection_repeats (
  connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  PRIMARY KEY (connection_id, event_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
  community_id TEXT REFERENCES communities(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK ((event_id IS NOT NULL) <> (community_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (target_user_id IS NOT NULL OR event_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS event_views (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_events_city_starts ON events(city, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_status ON events(status, starts_at);
CREATE INDEX IF NOT EXISTS idx_members_user ON event_members(user_id, status);
CREATE INDEX IF NOT EXISTS idx_intents_user ON intents(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_event ON messages(event_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_community ON messages(community_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_connections_low ON connections(user_low);
CREATE INDEX IF NOT EXISTS idx_connections_high ON connections(user_high);
CREATE INDEX IF NOT EXISTS idx_meet_again_pair ON meet_again(to_user_id, from_user_id);
