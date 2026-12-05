CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name VARCHAR(80) NOT NULL,
  occupation VARCHAR(100),
  company VARCHAR(120),
  city VARCHAR(80) NOT NULL,
  neighborhood VARCHAR(100),
  bio VARCHAR(500),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE user_interests (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interest_id UUID NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
  PRIMARY KEY(user_id,interest_id)
);

CREATE TABLE communities (
  id UUID PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('community','circle')),
  city VARCHAR(80) NOT NULL,
  neighborhood VARCHAR(100),
  owner_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE community_members (
  community_id UUID NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(community_id,user_id)
);

CREATE TABLE events (
  id UUID PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  description TEXT,
  category TEXT NOT NULL CHECK(category IN ('dinner','sports','gaming','workshop','music','fitness','outdoor','cultural','food','local')),
  city VARCHAR(80) NOT NULL,
  neighborhood VARCHAR(100) NOT NULL,
  venue_name VARCHAR(160),
  travel_minutes INTEGER NOT NULL DEFAULT 20 CHECK(travel_minutes >= 0),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  price_inr INTEGER NOT NULL DEFAULT 0 CHECK(price_inr >= 0),
  capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 500),
  host_id UUID NOT NULL REFERENCES users(id),
  community_id UUID REFERENCES communities(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK(ends_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE event_members (
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'joined' CHECK(status IN ('joined','waitlisted','cancelled')),
  attended BOOLEAN,
  checked_in_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(event_id,user_id)
);
CREATE TABLE intents (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  social_goal TEXT NOT NULL CHECK(social_goal IN ('meet_new_people','find_something','go_out_tonight','activity_partners','regular_group','try_something_new','join_community')),
  budget_inr INTEGER CHECK(budget_inr IS NULL OR budget_inr >= 0),
  city VARCHAR(80) NOT NULL,
  neighborhood VARCHAR(100),
  category TEXT,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','planned','expired')),
  planned_event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK(window_end > window_start)
);
CREATE TABLE event_reviews (
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_rating SMALLINT NOT NULL CHECK(host_rating BETWEEN 1 AND 5),
  experience_rating SMALLINT NOT NULL CHECK(experience_rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(event_id,user_id)
);
CREATE TABLE meet_again (
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(event_id,from_user_id,to_user_id),
  CHECK(from_user_id <> to_user_id)
);
CREATE TABLE connections (
  id UUID PRIMARY KEY,
  user_low UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  repeat_count INTEGER NOT NULL DEFAULT 0 CHECK(repeat_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_interaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_low,user_high),
  CHECK(user_low < user_high)
);
CREATE TABLE connection_repeats (
  connection_id UUID NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  PRIMARY KEY(connection_id,event_id)
);
CREATE TABLE messages (
  id UUID PRIMARY KEY,
  event_id UUID REFERENCES events(id) ON DELETE CASCADE,
  community_id UUID REFERENCES communities(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id),
  body VARCHAR(2000) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK((event_id IS NOT NULL) <> (community_id IS NOT NULL))
);
CREATE TABLE notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(60) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE reports (
  id UUID PRIMARY KEY,
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  reason VARCHAR(1000) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK(target_user_id IS NOT NULL OR event_id IS NOT NULL)
);
CREATE TABLE event_views (
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(event_id,user_id)
);

CREATE INDEX idx_events_city_starts ON events(city,starts_at) WHERE status='scheduled';
CREATE INDEX idx_events_neighborhood_starts ON events(neighborhood,starts_at) WHERE status='scheduled';
CREATE INDEX idx_members_user_status ON event_members(user_id,status);
CREATE INDEX idx_messages_event_created ON messages(event_id,created_at);
CREATE INDEX idx_messages_community_created ON messages(community_id,created_at);
CREATE INDEX idx_notifications_user_created ON notifications(user_id,created_at DESC);
CREATE INDEX idx_connections_low ON connections(user_low);
CREATE INDEX idx_connections_high ON connections(user_high);

INSERT INTO interests(name) VALUES
 ('art'),('food'),('music'),('sports'),('gaming'),('fitness'),('workshops'),('outdoors'),('culture')
ON CONFLICT(name) DO NOTHING;