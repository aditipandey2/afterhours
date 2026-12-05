import crypto from 'crypto';
import { hashPassword } from './auth';
import { many, one, run, transaction } from './db';

const DEMO_PASSWORD = 'demo1234';

function atLocal(dayOffset: number, hour: number, minute: number): string {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function nextEvening(hour: number, minute: number): string {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() < Date.now() + 45 * 60 * 1000) date.setDate(date.getDate() + 1);
  return date.toISOString();
}

function plusHours(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 60 * 60 * 1000).toISOString();
}

export function seedIfEmpty(): void {
  const existing = one<{ n: number }>('SELECT COUNT(*) AS n FROM users');
  if (existing && Number(existing.n) > 0) return;

  transaction(() => {
    const password = hashPassword(DEMO_PASSWORD);
    const interestNames = ['art', 'food', 'music', 'sports', 'gaming', 'fitness', 'workshops', 'outdoors', 'culture'];
    const interests = new Map<string, string>();
    for (const name of interestNames) {
      const id = crypto.randomUUID();
      interests.set(name, id);
      run('INSERT INTO interests (id, name) VALUES (?, ?)', id, name);
    }

    const user = (input: {
      email: string;
      name: string;
      neighborhood: string;
      occupation: string;
      company?: string;
      bio: string;
      verified?: boolean;
      likes: string[];
    }) => {
      const id = crypto.randomUUID();
      run(
        `INSERT INTO users (id, email, password_hash, name, occupation, company, city, neighborhood, bio, verified, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Pune', ?, ?, ?, ?)`,
        id,
        input.email,
        password,
        input.name,
        input.occupation,
        input.company ?? null,
        input.neighborhood,
        input.bio,
        input.verified ? 1 : 0,
        atLocal(-40, 10, 0),
      );
      for (const like of input.likes) {
        run(
          'INSERT INTO user_interests (user_id, interest_id) VALUES (?, ?)',
          id,
          interests.get(like)!,
        );
      }
      return id;
    };

    const aisha = user({
      email: 'aisha@afterhours.local',
      name: 'Aisha Kapoor',
      neighborhood: 'Koregaon Park',
      occupation: 'Product designer',
      company: 'Northstar',
      bio: 'Free most evenings. Would rather make something than scroll.',
      verified: true,
      likes: ['art', 'food', 'music'],
    });
    const neel = user({
      email: 'neel@afterhours.local',
      name: 'Neel Shah',
      neighborhood: 'Baner',
      occupation: 'Architect',
      bio: 'In the city on weeknights.',
      verified: true,
      likes: ['sports', 'food'],
    });
    const ravi = user({
      email: 'ravi@afterhours.local',
      name: 'Ravi Menon',
      neighborhood: 'Koregaon Park',
      occupation: 'Studio host',
      company: 'Clay Room',
      bio: 'I host small first-timer workshops.',
      verified: true,
      likes: ['art', 'workshops'],
    });
    const meera = user({
      email: 'meera@afterhours.local',
      name: 'Meera Iyer',
      neighborhood: 'Kalyani Nagar',
      occupation: 'Writer',
      bio: 'Looking for low-key weeknights.',
      verified: true,
      likes: ['music', 'food'],
    });
    const kabir = user({
      email: 'kabir@afterhours.local',
      name: 'Kabir Das',
      neighborhood: 'Viman Nagar',
      occupation: 'Engineer',
      bio: 'New to Pune, trying not to spend another Saturday alone.',
      verified: true,
      likes: ['art', 'gaming'],
    });
    const anya = user({
      email: 'anya@afterhours.local',
      name: 'Anya Deshpande',
      neighborhood: 'Koregaon Park',
      occupation: 'Teacher',
      bio: 'I say yes to things I have never tried.',
      verified: false,
      likes: ['art', 'culture'],
    });
    const sara = user({
      email: 'sara@afterhours.local',
      name: 'Sara Qureshi',
      neighborhood: 'Koregaon Park',
      occupation: 'Coach',
      bio: 'Easy morning miles, no pace pressure.',
      verified: true,
      likes: ['fitness', 'outdoors'],
    });
    const arjun = user({
      email: 'arjun@afterhours.local',
      name: 'Arjun Patel',
      neighborhood: 'Hinjewadi',
      occupation: 'Game designer',
      bio: 'Board games, eight people, home by midnight.',
      verified: true,
      likes: ['gaming'],
    });
    const leela = user({
      email: 'leela@afterhours.local',
      name: 'Leela Nair',
      neighborhood: 'Koregaon Park',
      occupation: 'Chef',
      company: 'Supper Club',
      bio: 'Neighbourhood dinners for people who do not know each other yet.',
      verified: true,
      likes: ['food', 'culture'],
    });

    const createEvent = (input: {
      title: string;
      description: string;
      category: string;
      neighborhood: string;
      venue: string;
      travel: number;
      starts: string;
      hours: number;
      price: number;
      capacity: number;
      hostId: string;
      status: 'scheduled' | 'completed';
      communityId?: string;
    }) => {
      const id = crypto.randomUUID();
      run(
        `INSERT INTO events (
          id, title, description, category, city, neighborhood, venue_name, travel_minutes,
          starts_at, ends_at, price_inr, capacity, host_id, community_id, status, created_at
        ) VALUES (?, ?, ?, ?, 'Pune', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.title,
        input.description,
        input.category,
        input.neighborhood,
        input.venue,
        input.travel,
        input.starts,
        plusHours(input.starts, input.hours),
        input.price,
        input.capacity,
        input.hostId,
        input.communityId ?? null,
        input.status,
        atLocal(-21, 9, 0),
      );
      return id;
    };

    const attend = (eventId: string, userId: string, attended: boolean | null) => {
      run(
        `INSERT INTO event_members (event_id, user_id, status, attended, checked_in_at, joined_at)
         VALUES (?, ?, 'joined', ?, ?, ?)`,
        eventId,
        userId,
        attended == null ? null : attended ? 1 : 0,
        attended ? atLocal(-1, 19, 0) : null,
        atLocal(-15, 12, 0),
      );
    };

    const review = (eventId: string, userId: string, hostRating: number, experienceRating: number, comment: string) => {
      run(
        `INSERT INTO event_reviews (event_id, user_id, host_rating, experience_rating, comment, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        eventId,
        userId,
        hostRating,
        experienceRating,
        comment,
        atLocal(-18, 22, 0),
      );
    };

    const communityId = crypto.randomUUID();
    run(
      `INSERT INTO communities (id, name, description, kind, city, neighborhood, owner_id, created_at)
       VALUES (?, ?, ?, 'community', 'Pune', 'Koregaon Park', ?, ?)`,
      communityId,
      'Koregaon Park Creatives',
      'A recurring small group for people who like making things after work.',
      ravi,
      atLocal(-30, 11, 0),
    );
    for (const member of [ravi, meera, kabir, anya, neel]) {
      run(
        `INSERT INTO community_members (community_id, user_id, joined_at) VALUES (?, ?, ?)`,
        communityId,
        member,
        atLocal(-20, 11, 0),
      );
    }

    const workshop = createEvent({
      title: 'Creative workshop',
      description: 'A first-timer clay evening. Six seats, no experience needed, you leave with something you made.',
      category: 'workshop',
      neighborhood: 'Koregaon Park',
      venue: 'Clay Room, Lane 7',
      travel: 15,
      starts: nextEvening(19, 30),
      hours: 2,
      price: 850,
      capacity: 6,
      hostId: ravi,
      status: 'scheduled',
      communityId,
    });
    attend(workshop, ravi, null);
    attend(workshop, meera, null);
    attend(workshop, kabir, null);
    attend(workshop, anya, null);

    const games = createEvent({
      title: 'Board games and new people',
      description: 'Easy games, a table of eight, and no need to arrive with a friend.',
      category: 'gaming',
      neighborhood: 'Hinjewadi',
      venue: 'Table 4, Hinjewadi',
      travel: 45,
      starts: nextEvening(20, 0),
      hours: 3,
      price: 499,
      capacity: 8,
      hostId: arjun,
      status: 'scheduled',
    });
    attend(games, arjun, null);

    const music = createEvent({
      title: 'Acoustic evening',
      description: 'Three local sets in a cafe. Come alone, stay if the room feels right.',
      category: 'music',
      neighborhood: 'Kalyani Nagar',
      venue: 'Blue Tile Cafe',
      travel: 25,
      starts: nextEvening(21, 0),
      hours: 2,
      price: 700,
      capacity: 16,
      hostId: meera,
      status: 'scheduled',
    });
    attend(music, meera, null);

    const easyRun = createEvent({
      title: 'Easy park run',
      description: 'Four kilometres, all paces, coffee after. A regular group, not a race.',
      category: 'fitness',
      neighborhood: 'Koregaon Park',
      venue: 'Jogger’s Park gate',
      travel: 10,
      starts: atLocal(1, 7, 30),
      hours: 1,
      price: 0,
      capacity: 12,
      hostId: sara,
      status: 'scheduled',
    });
    attend(easyRun, sara, null);

    const tasting = createEvent({
      title: 'Tasting menu',
      description: 'A long seated dinner. Excellent, and well over a casual budget.',
      category: 'dinner',
      neighborhood: 'Koregaon Park',
      venue: 'Fort House',
      travel: 12,
      starts: atLocal(3, 20, 0),
      hours: 3,
      price: 2200,
      capacity: 10,
      hostId: leela,
      status: 'scheduled',
    });
    attend(tasting, leela, null);

    const clay = createEvent({
      title: 'Clay and conversation',
      description: 'Last month’s studio night. Kept so host reputation has a history.',
      category: 'workshop',
      neighborhood: 'Koregaon Park',
      venue: 'Clay Room, Lane 7',
      travel: 15,
      starts: atLocal(-20, 19, 30),
      hours: 2,
      price: 800,
      capacity: 6,
      hostId: ravi,
      status: 'completed',
    });
    for (const person of [ravi, meera, kabir, anya, neel, sara]) attend(clay, person, true);
    review(clay, meera, 5, 5, 'Calm room, easy to talk.');
    review(clay, kabir, 5, 4, 'I came alone and stayed for the whole thing.');
    review(clay, anya, 5, 5, 'First workshop. I would go again.');
    review(clay, neel, 5, 4, 'Small enough that nobody disappeared into their phone.');
    review(clay, sara, 4, 5, 'Host was clear and kind.');

    const dinner = createEvent({
      title: 'Neighbourhood dinner',
      description: 'A shared table for people who live nearby and arrived separately.',
      category: 'dinner',
      neighborhood: 'Koregaon Park',
      venue: 'Supper Club, North Main Road',
      travel: 8,
      starts: atLocal(-12, 20, 0),
      hours: 2,
      price: 900,
      capacity: 8,
      hostId: leela,
      status: 'completed',
    });
    for (const person of [leela, aisha, neel, kabir]) attend(dinner, person, true);
    review(dinner, aisha, 5, 5, 'I knew nobody at 8 and had plans by 10.');
    review(dinner, neel, 5, 4, 'Easy table. Worth the cab from Baner.');
    review(dinner, kabir, 4, 5, 'Would sit with this group again.');

    const coffee = createEvent({
      title: 'Sunday coffee',
      description: 'A short follow-up for two people who met at the dinner.',
      category: 'food',
      neighborhood: 'Koregaon Park',
      venue: 'Filter Bar',
      travel: 10,
      starts: atLocal(-3, 11, 0),
      hours: 1,
      price: 0,
      capacity: 4,
      hostId: aisha,
      status: 'completed',
    });
    attend(coffee, aisha, true);
    attend(coffee, neel, true);

    const now = atLocal(-11, 22, 0);
    run(
      `INSERT INTO meet_again (event_id, from_user_id, to_user_id, created_at) VALUES (?, ?, ?, ?)`,
      dinner, aisha, neel, now,
    );
    run(
      `INSERT INTO meet_again (event_id, from_user_id, to_user_id, created_at) VALUES (?, ?, ?, ?)`,
      dinner, neel, aisha, now,
    );
    const connectionId = crypto.randomUUID();
    const [low, high] = aisha < neel ? [aisha, neel] : [neel, aisha];
    run(
      `INSERT INTO connections (id, user_low, user_high, source_event_id, repeat_count, created_at, last_interaction_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`,
      connectionId, low, high, dinner, now, atLocal(-3, 12, 0),
    );
    run(
      `INSERT INTO connection_repeats (connection_id, event_id) VALUES (?, ?)`,
      connectionId, coffee,
    );

    run(
      `INSERT INTO messages (id, event_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      workshop,
      ravi,
      'Doors at 7:15. Aprons are here, just bring yourself.',
      atLocal(0, 9, 0),
    );
    run(
      `INSERT INTO messages (id, event_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      workshop,
      meera,
      'Coming from Kalyani Nagar. Happy to share a cab if anyone is nearby.',
      atLocal(0, 9, 20),
    );
    run(
      `INSERT INTO messages (id, community_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      communityId,
      ravi,
      'Next studio night is up. Six seats, first-timers welcome.',
      atLocal(-1, 18, 0),
    );

    run(
      `INSERT INTO notifications (id, user_id, type, payload, created_at) VALUES (?, ?, 'welcome', ?, ?)`,
      crypto.randomUUID(),
      aisha,
      JSON.stringify({ text: 'Your Pune graph already has one connection: Neel, from the neighbourhood dinner.' }),
      atLocal(-3, 12, 30),
    );
  });

  // Touch the query so a failed seed surfaces before the first request.
  many('SELECT id FROM users LIMIT 1');
}
