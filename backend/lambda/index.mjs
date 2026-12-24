import { createHash, randomBytes } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb';

const TABLE_NAME = process.env.TABLE_NAME || 'shyi-site-data';
const GITHUB_USER = process.env.GITHUB_USER || 'Sherry2i';
const HASH_SALT = process.env.HASH_SALT || 'shyi-me-cookie-less-v1';

const ALLOWED_ORIGINS = new Set([
  'https://shyi.me',
  'https://sherry2i.github.io',
  'https://delightful-river-0defb1710.azurestaticapps.net',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:4180',
  'http://localhost:4173'
]);

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true }
});

function getCorsHeaders(event) {
  const reqOrigin = event?.headers?.origin || event?.headers?.Origin || '';
  const allowOrigin =
    ALLOWED_ORIGINS.has(reqOrigin) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(reqOrigin)
      ? reqOrigin
      : 'https://shyi.me';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-amz-content-sha256',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function json(statusCode, body, event, cacheControl = 'no-store') {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      ...getCorsHeaders(event)
    },
    body: JSON.stringify(body)
  };
}

function getHeader(headers, name) {
  if (!headers) return '';
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return String(v || '');
  }
  return '';
}

function getViewerGeo(event) {
  const rawCity = getHeader(event.headers, 'cloudfront-viewer-city');
  const country = getHeader(event.headers, 'cloudfront-viewer-country').toUpperCase().slice(0, 8);
  let city = '';
  if (rawCity) {
    try {
      city = decodeURIComponent(rawCity).slice(0, 40);
    } catch {
      city = rawCity.slice(0, 40);
    }
  }
  return {
    city: cleanText(city, 40),
    country: cleanText(country, 8)
  };
}

function getClientIp(event) {
  const fwd = getHeader(event.headers, 'x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return event?.requestContext?.http?.sourceIp || '0.0.0.0';
}

function shortHash(input) {
  return createHash('sha256').update(`${HASH_SALT}:${input}`).digest('hex').slice(0, 20);
}

function cleanText(value, maxLen) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isValidCountKey(key) {
  return typeof key === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(key);
}

function getUtcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function parseBody(event) {
  if (!event.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  if (raw.length > 4096) throw new Error('Payload too large');
  return JSON.parse(raw);
}

async function checkRateLimit(bucket, ip, limitPerMinute) {
  const minute = Math.floor(Date.now() / 60000);
  const ipHash = shortHash(ip);
  const ttl = Math.floor(Date.now() / 1000) + 180;
  const res = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { pk: `RL#${bucket}#${ipHash}`, sk: String(minute) },
      UpdateExpression: 'ADD #c :one SET #ttl = :ttl',
      ExpressionAttributeNames: { '#c': 'count', '#ttl': 'ttl' },
      ExpressionAttributeValues: { ':one': 1, ':ttl': ttl },
      ReturnValues: 'UPDATED_NEW'
    })
  );
  return (res.Attributes?.count || 0) <= limitPerMinute;
}

async function addActivity({ type, label, geo }) {
  const now = Date.now();
  const id = randomBytes(3).toString('hex');
  await ddb.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        pk: 'ACTIVITY',
        sk: `${String(now).padStart(14, '0')}#${id}`,
        type,
        label: cleanText(label, 80),
        city: geo.city,
        country: geo.country,
        createdAt: new Date(now).toISOString(),
        ttl: Math.floor(now / 1000) + 30 * 86400
      }
    })
  );
}

async function handleGetStats(event) {
  const [countersRes, songsRes, activityRes, requestsRes] = await Promise.all([
    ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { pk: 'SITE', sk: 'COUNTERS' } })),
    ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': 'SONG' },
        Limit: 100
      })
    ),
    ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': 'ACTIVITY' },
        ScanIndexForward: false,
        Limit: 8
      })
    ),
    ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': 'REQUEST' },
        ScanIndexForward: false,
        Limit: 10
      })
    )
  ]);

  const counters = countersRes.Item || { pv: 0, uv: 0, pokes: 0 };
  const songs = {};
  for (const item of songsRes.Items || []) {
    songs[item.sk] = {
      plays: Number(item.plays) || 0,
      likes: Number(item.likes) || 0,
      title: item.title || '',
      artist: item.artist || ''
    };
  }

  return json(
    200,
    {
      pv: Number(counters.pv) || 0,
      uv: Number(counters.uv) || 0,
      pokes: Number(counters.pokes) || 0,
      songs,
      recent: (activityRes.Items || []).map((x) => ({
        type: x.type,
        label: x.label || '',
        city: x.city || '',
        country: x.country || '',
        createdAt: x.createdAt
      })),
      requests: (requestsRes.Items || []).map((x) => ({
        title: x.title || '',
        artist: x.artist || '',
        note: x.note || '',
        city: x.city || '',
        country: x.country || '',
        createdAt: x.createdAt
      })),
      viewer: getViewerGeo(event),
      updatedAt: new Date().toISOString()
    },
    event,
    'public, max-age=15, s-maxage=15'
  );
}

async function handleVisit(event) {
  const ip = getClientIp(event);
  const allowed = await checkRateLimit('visit', ip, 10);
  if (!allowed) return json(429, { error: 'Too many requests' }, event);

  const ua = getHeader(event.headers, 'user-agent');
  const today = getUtcDateKey();
  const visitorHash = shortHash(`${today}:${ip}:${ua}`);
  const geo = getViewerGeo(event);
  let isNewVisitor = false;

  try {
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          pk: `UV#${today}`,
          sk: visitorHash,
          city: geo.city,
          country: geo.country,
          ttl: Math.floor(Date.now() / 1000) + 2 * 86400
        },
        ConditionExpression: 'attribute_not_exists(sk)'
      })
    );
    isNewVisitor = true;
  } catch (err) {
    if (err.name !== 'ConditionalCheckFailedException') throw err;
  }

  const updateRes = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { pk: 'SITE', sk: 'COUNTERS' },
      UpdateExpression: isNewVisitor
        ? 'ADD pv :one, uv :one SET updatedAt = :now'
        : 'ADD pv :one SET updatedAt = :now',
      ExpressionAttributeValues: {
        ':one': 1,
        ':now': new Date().toISOString()
      },
      ReturnValues: 'ALL_NEW'
    })
  );

  const c = updateRes.Attributes || {};
  return json(
    200,
    {
      pv: Number(c.pv) || 0,
      uv: Number(c.uv) || 0,
      pokes: Number(c.pokes) || 0,
      isNewVisitor,
      viewer: geo
    },
    event
  );
}

async function handlePoke(event) {
  const ip = getClientIp(event);
  const allowed = await checkRateLimit('poke', ip, 6);
  if (!allowed) return json(429, { error: 'Rate limit exceeded' }, event);

  const geo = getViewerGeo(event);
  const res = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { pk: 'SITE', sk: 'COUNTERS' },
      UpdateExpression: 'ADD pokes :one SET updatedAt = :now',
      ExpressionAttributeValues: { ':one': 1, ':now': new Date().toISOString() },
      ReturnValues: 'ALL_NEW'
    })
  );

  await addActivity({ type: 'poke', label: '打了个招呼', geo });
  return json(200, { pokes: Number(res.Attributes?.pokes) || 0, viewer: geo }, event);
}

async function handleMusicPlay(event) {
  const ip = getClientIp(event);
  const allowed = await checkRateLimit('play', ip, 12);
  if (!allowed) return json(429, { error: 'Rate limit exceeded' }, event);

  const body = parseBody(event);
  const countKey = body.countKey;
  if (!isValidCountKey(countKey)) return json(400, { error: 'Invalid countKey' }, event);

  const title = cleanText(body.title, 80);
  const artist = cleanText(body.artist, 80);
  const geo = getViewerGeo(event);

  const res = await ddb.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: { pk: 'SONG', sk: countKey },
      UpdateExpression: 'ADD plays :one SET title = :title, artist = :artist, updatedAt = :now',
      ExpressionAttributeValues: {
        ':one': 1,
        ':title': title,
        ':artist': artist,
        ':now': new Date().toISOString()
      },
      ReturnValues: 'ALL_NEW'
    })
  );

  if (title) {
    await addActivity({ type: 'play', label: title, geo });
  }

  return json(
    200,
    {
      countKey,
      plays: Number(res.Attributes?.plays) || 0,
      likes: Number(res.Attributes?.likes) || 0
    },
    event
  );
}

async function handleMusicLike(event) {
  const ip = getClientIp(event);
  const allowed = await checkRateLimit('like', ip, 15);
  if (!allowed) return json(429, { error: 'Rate limit exceeded' }, event);

  const body = parseBody(event);
  const countKey = body.countKey;
  if (!isValidCountKey(countKey)) return json(400, { error: 'Invalid countKey' }, event);

  const action = body.action === 'unlike' ? 'unlike' : 'like';
  const title = cleanText(body.title, 80);
  const artist = cleanText(body.artist, 80);
  const geo = getViewerGeo(event);

  let updated;
  if (action === 'unlike') {
    try {
      const res = await ddb.send(
        new UpdateCommand({
          TableName: TABLE_NAME,
          Key: { pk: 'SONG', sk: countKey },
          UpdateExpression: 'ADD likes :neg SET updatedAt = :now',
          ConditionExpression: 'likes > :zero',
          ExpressionAttributeValues: {
            ':neg': -1,
            ':zero': 0,
            ':now': new Date().toISOString()
          },
          ReturnValues: 'ALL_NEW'
        })
      );
      updated = res.Attributes;
    } catch (err) {
      if (err.name === 'ConditionalCheckFailedException') {
        const cur = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { pk: 'SONG', sk: countKey } }));
        updated = cur.Item || { plays: 0, likes: 0 };
      } else {
        throw err;
      }
    }
  } else {
    const res = await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { pk: 'SONG', sk: countKey },
        UpdateExpression: 'ADD likes :one SET title = :title, artist = :artist, updatedAt = :now',
        ExpressionAttributeValues: {
          ':one': 1,
          ':title': title,
          ':artist': artist,
          ':now': new Date().toISOString()
        },
        ReturnValues: 'ALL_NEW'
      })
    );
    updated = res.Attributes;
    if (title) {
      await addActivity({ type: 'like', label: title, geo });
    }
  }

  return json(
    200,
    {
      countKey,
      plays: Number(updated?.plays) || 0,
      likes: Math.max(0, Number(updated?.likes) || 0)
    },
    event
  );
}

async function handleMusicRequest(event) {
  const ip = getClientIp(event);
  const allowed = await checkRateLimit('request', ip, 3);
  if (!allowed) return json(429, { error: '操作太频繁，请稍后再试' }, event);

  const body = parseBody(event);
  const title = cleanText(body.title, 60);
  const artist = cleanText(body.artist, 60);
  const note = cleanText(body.note, 120);
  if (!title) return json(400, { error: '请填写歌名' }, event);

  const geo = getViewerGeo(event);
  const now = Date.now();
  const id = randomBytes(3).toString('hex');
  const item = {
    pk: 'REQUEST',
    sk: `${String(now).padStart(14, '0')}#${id}`,
    title,
    artist,
    note,
    city: geo.city,
    country: geo.country,
    createdAt: new Date(now).toISOString()
  };

  await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
  await addActivity({ type: 'request', label: artist ? `${title} - ${artist}` : title, geo });

  return json(
    201,
    {
      ok: true,
      request: {
        title,
        artist,
        note,
        city: geo.city,
        country: geo.country,
        createdAt: item.createdAt
      }
    },
    event
  );
}

function parseContributionsHtml(html) {
  const totalMatch = html.match(
    /<h2[^>]*id="js-contribution-activity-description"[^>]*>([\s\S]*?)<\/h2>/i
  );
  const totalText = totalMatch ? totalMatch[1].replace(/\s+/g, ' ').trim() : '';
  const totalNumMatch = totalText.match(/([\d,]+)\s+contribution/i);

  const tipsById = new Map();
  const tipRegex = /<tool-tip\b[^>]*for="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/gi;
  for (const match of html.matchAll(tipRegex)) {
    tipsById.set(match[1], match[2].replace(/\s+/g, ' ').trim());
  }

  const days = [];
  const tdRegex = /<td\b[^>]*ContributionCalendar-day[^>]*>/gi;
  for (const match of html.matchAll(tdRegex)) {
    const tag = match[0];
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    if (!date) continue;
    const rawLevel = Number(tag.match(/data-level="([0-4])"/)?.[1] ?? 0);
    const level = Number.isInteger(rawLevel) && rawLevel >= 0 && rawLevel <= 4 ? rawLevel : 0;
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    const tip = id ? tipsById.get(id) || '' : '';
    const countMatch = tip.match(/^([\d,]+)\s+contribution/i);
    const count = countMatch ? Number(countMatch[1].replace(/,/g, '')) || 0 : 0;
    days.push({ date, level, count });
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  const summed = days.reduce((sum, d) => sum + d.count, 0);
  const total = totalNumMatch ? Number(totalNumMatch[1].replace(/,/g, '')) || summed : summed;

  return { total, days };
}

async function handleGitHub(event) {
  const now = Date.now();
  const cachedRes = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: { pk: 'GITHUB', sk: 'LATEST' } }));
  const cached = cachedRes.Item;
  const hasHeatmapCache = Array.isArray(cached?.payload?.days) && cached.payload.days.length > 0;
  const cacheFresh = hasHeatmapCache && cached.fetchedAtMs && now - cached.fetchedAtMs < 30 * 60 * 1000;

  if (cacheFresh) {
    return json(200, cached.payload, event, 'public, max-age=300, s-maxage=600');
  }

  try {
    const res = await fetch(`https://github.com/users/${encodeURIComponent(GITHUB_USER)}/contributions`, {
      headers: {
        Accept: 'text/html',
        'User-Agent': 'shyi-me-site-backend'
      }
    });

    if (!res.ok) {
      if (hasHeatmapCache) {
        return json(200, { ...cached.payload, stale: true }, event, 'public, max-age=120, s-maxage=300');
      }
      return json(502, { error: 'GitHub contributions unavailable' }, event);
    }

    const html = await res.text();
    const { total, days } = parseContributionsHtml(html);

    if (days.length === 0) {
      if (hasHeatmapCache) {
        return json(200, { ...cached.payload, stale: true }, event, 'public, max-age=120, s-maxage=300');
      }
      return json(502, { error: 'GitHub contributions parse failed' }, event);
    }

    const payload = {
      user: GITHUB_USER,
      total,
      days,
      updatedAt: new Date(now).toISOString()
    };

    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          pk: 'GITHUB',
          sk: 'LATEST',
          fetchedAtMs: now,
          payload
        }
      })
    );

    return json(200, payload, event, 'public, max-age=300, s-maxage=600');
  } catch {
    if (hasHeatmapCache) {
      return json(200, { ...cached.payload, stale: true }, event, 'public, max-age=120, s-maxage=300');
    }
    return json(502, { error: 'GitHub fetch failed' }, event);
  }
}

export async function handler(event) {
  const method = (event?.requestContext?.http?.method || event?.httpMethod || 'GET').toUpperCase();
  const path = (event?.rawPath || event?.path || '/').replace(/\/+$/, '') || '/';
  const isRead = method === 'GET' || method === 'HEAD';

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: getCorsHeaders(event),
      body: ''
    };
  }

  try {
    let response;
    if (isRead && path === '/api/health') {
      response = json(200, { ok: true, region: process.env.AWS_REGION || 'unknown' }, event);
    } else if (isRead && path === '/api/stats') {
      response = await handleGetStats(event);
    } else if (method === 'POST' && path === '/api/visit') {
      response = await handleVisit(event);
    } else if (method === 'POST' && path === '/api/poke') {
      response = await handlePoke(event);
    } else if (method === 'POST' && path === '/api/music/play') {
      response = await handleMusicPlay(event);
    } else if (method === 'POST' && path === '/api/music/like') {
      response = await handleMusicLike(event);
    } else if (method === 'POST' && path === '/api/music/request') {
      response = await handleMusicRequest(event);
    } else if (isRead && path === '/api/github') {
      response = await handleGitHub(event);
    } else {
      response = json(404, { error: 'Not found' }, event);
    }

    if (method === 'HEAD') {
      return { ...response, body: '' };
    }
    return response;
  } catch (err) {
    console.error('Handler error:', err);
    const errRes = json(500, { error: 'Internal error' }, event);
    return method === 'HEAD' ? { ...errRes, body: '' } : errRes;
  }
}
