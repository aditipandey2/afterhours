import { Router } from 'express';
import { optionalUser, requireUser } from '../auth';
import { createEvent, getEvent, listEvents } from '../events';
import { asInt, isCategory, requireString, route } from '../http';

export const eventsRouter = Router();

eventsRouter.get('/', route((req, res) => {
  const maxPrice = req.query.maxPrice == null ? undefined : asInt(req.query.maxPrice);
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;

  if (req.query.maxPrice != null && maxPrice == null) {
    res.status(400).json({ error: 'INVALID_INPUT', message: 'maxPrice must be an integer' });
    return;
  }
  if (category && !isCategory(category)) {
    res.status(400).json({ error: 'INVALID_CATEGORY', message: 'Unknown event category' });
    return;
  }

  const data = listEvents({
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
    neighborhood: typeof req.query.neighborhood === 'string' ? req.query.neighborhood : undefined,
    category,
    maxPrice,
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
  });
  res.json({ data });
}));

eventsRouter.get('/:id', optionalUser, route((req, res) => {
  const id = typeof req.params.id === 'string' ? req.params.id : req.params.id[0];
  res.json({ data: getEvent(id, req.userId) });
}));

eventsRouter.post('/', requireUser, route((req, res) => {
  const category = requireString(req.body.category, 'Category');
  if (!isCategory(category)) {
    res.status(400).json({ error: 'INVALID_CATEGORY', message: 'Unknown event category' });
    return;
  }

  const travelMinutes = asInt(req.body.travelMinutes) ?? 20;
  const priceInr = asInt(req.body.priceInr) ?? 0;
  const capacity = asInt(req.body.capacity);
  if (travelMinutes < 0 || priceInr < 0 || capacity == null || capacity <= 0) {
    res.status(400).json({ error: 'INVALID_INPUT', message: 'Check travelMinutes, priceInr, and capacity' });
    return;
  }

  const event = createEvent(req.userId!, {
    title: requireString(req.body.title, 'Title'),
    description: typeof req.body.description === 'string' ? req.body.description.trim() || null : null,
    category,
    city: requireString(req.body.city, 'City'),
    neighborhood: requireString(req.body.neighborhood, 'Neighborhood'),
    venueName: typeof req.body.venueName === 'string' ? req.body.venueName.trim() || null : null,
    travelMinutes,
    startsAt: requireString(req.body.startsAt, 'startsAt'),
    endsAt: typeof req.body.endsAt === 'string' ? req.body.endsAt.trim() || null : null,
    priceInr,
    capacity,
    communityId: typeof req.body.communityId === 'string' ? req.body.communityId : null,
  });
  res.status(201).json({ data: event });
}));
