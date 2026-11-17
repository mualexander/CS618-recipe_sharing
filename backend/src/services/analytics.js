import mongoose from 'mongoose'
import { Recipe } from '../models/recipe.js'
import { Like, Rating, Comment, View } from '../models/social.js'
import { User } from '../models/user.js'
import { HttpError, notFound, forbidden } from '../middleware/errors.js'

const DAY_MS = 24 * 60 * 60 * 1000
const oid = (id) => new mongoose.Types.ObjectId(String(id))

// --- helpers ---------------------------------------------------------------

export function parseWindow({ days = 30, tz = 'UTC' } = {}) {
  const n = Math.min(365, Math.max(1, Number(days) || 30))
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz })
  } catch {
    throw new HttpError(400, 'invalid timezone')
  }
  // One extra day of slack covers timezone offsets; fillSeries drops days outside the window.
  return { days: n, tz, since: new Date(Date.now() - n * DAY_MS) }
}

// Returns every calendar day in the window (oldest first) as YYYY-MM-DD in tz.
function dayKeys({ days, tz }) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz })
  const keys = []
  for (let i = days - 1; i >= 0; i--) keys.push(fmt.format(new Date(Date.now() - i * DAY_MS)))
  return keys
}

// Pipeline stages that bucket documents by calendar day.
const byDay = (tz, dateField = '$createdAt') => [
  {
    $group: {
      _id: { $dateToString: { format: '%Y-%m-%d', date: dateField, timezone: tz } },
      count: { $sum: 1 },
    },
  },
]

// Converts [{ _id: 'YYYY-MM-DD', count }] into a zero-filled series.
function fillSeries(rows, window) {
  const counts = new Map(rows.map((r) => [r._id, r.count]))
  return dayKeys(window).map((date) => ({ date, count: counts.get(date) ?? 0 }))
}

const recipeLookup = [
  {
    $lookup: {
      from: 'recipes',
      localField: '_id',
      foreignField: '_id',
      as: 'recipe',
      pipeline: [{ $project: { title: 1, imageUrl: 1, author: 1, stats: 1 } }],
    },
  },
  { $unwind: '$recipe' },
  {
    $lookup: {
      from: 'users',
      localField: 'recipe.author',
      foreignField: '_id',
      as: 'recipe.author',
      pipeline: [{ $project: { username: 1, displayName: 1 } }],
    },
  },
  { $unwind: '$recipe.author' },
]

function ratingDistribution(rows) {
  const counts = new Map(rows.map((r) => [r._id, r.count]))
  return [1, 2, 3, 4, 5].map((value) => ({ value, count: counts.get(value) ?? 0 }))
}

// --- site-wide -------------------------------------------------------------

// Most-liked recipes, either all-time or within the window ("trending").
export async function topLikedRecipes({ since, limit = 10 } = {}) {
  return Like.aggregate([
    ...(since ? [{ $match: { createdAt: { $gte: since } } }] : []),
    { $group: { _id: '$recipe', likes: { $sum: 1 } } },
    { $sort: { likes: -1, _id: -1 } },
    { $limit: limit },
    ...recipeLookup,
    { $project: { _id: 0, recipe: 1, likes: 1 } },
  ])
}

// Highest average rating; requires a minimum number of ratings so a single
// 5-star vote can't top the chart.
export async function topRatedRecipes({ minRatings = 2, limit = 10 } = {}) {
  return Rating.aggregate([
    { $group: { _id: '$recipe', avg: { $avg: '$value' }, count: { $sum: 1 } } },
    { $match: { count: { $gte: minRatings } } },
    { $sort: { avg: -1, count: -1 } },
    { $limit: limit },
    ...recipeLookup,
    { $project: { _id: 0, recipe: 1, avg: { $round: ['$avg', 2] }, count: 1 } },
  ])
}

// Authors ranked by total likes received across all their recipes.
export async function topAuthors({ limit = 10 } = {}) {
  return Recipe.aggregate([
    {
      $group: {
        _id: '$author',
        recipes: { $sum: 1 },
        likes: { $sum: '$stats.likes' },
        views: { $sum: '$stats.views' },
      },
    },
    { $sort: { likes: -1, recipes: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'author',
        pipeline: [{ $project: { username: 1, displayName: 1, avatarUrl: 1 } }],
      },
    },
    { $unwind: '$author' },
    { $project: { _id: 0, author: 1, recipes: 1, likes: 1, views: 1 } },
  ])
}

export async function popularTags({ limit = 15 } = {}) {
  const rows = await Recipe.aggregate([
    { $unwind: '$tags' },
    { $group: { _id: '$tags', count: { $sum: 1 }, likes: { $sum: '$stats.likes' } } },
    { $sort: { count: -1, likes: -1 } },
    { $limit: limit },
  ])
  return rows.map((r) => ({ tag: r._id, count: r.count, likes: r.likes }))
}

export async function siteAnalytics(query = {}) {
  const window = parseWindow(query)
  const sinceMatch = { $match: { createdAt: { $gte: window.since } } }

  const [
    totals,
    trending,
    allTimeLiked,
    topRated,
    authors,
    tags,
    likesPerDay,
    recipesPerDay,
    commentsPerDay,
  ] = await Promise.all([
    Promise.all([
      User.estimatedDocumentCount(),
      Recipe.estimatedDocumentCount(),
      Like.estimatedDocumentCount(),
      Comment.estimatedDocumentCount(),
      Rating.estimatedDocumentCount(),
    ]).then(([users, recipes, likes, comments, ratings]) => ({
      users,
      recipes,
      likes,
      comments,
      ratings,
    })),
    topLikedRecipes({ since: window.since }),
    topLikedRecipes({}),
    topRatedRecipes({}),
    topAuthors({}),
    popularTags({}),
    Like.aggregate([sinceMatch, ...byDay(window.tz)]),
    Recipe.aggregate([sinceMatch, ...byDay(window.tz)]),
    Comment.aggregate([sinceMatch, ...byDay(window.tz)]),
  ])

  return {
    window: { days: window.days, tz: window.tz },
    totals,
    trending,
    topLiked: allTimeLiked,
    topRated,
    topAuthors: authors,
    popularTags: tags,
    activity: {
      likes: fillSeries(likesPerDay, window),
      recipes: fillSeries(recipesPerDay, window),
      comments: fillSeries(commentsPerDay, window),
    },
  }
}

// --- per-user --------------------------------------------------------------

export async function userAnalytics(userId, query = {}) {
  const window = parseWindow(query)
  const author = oid(userId)
  const recipes = await Recipe.find({ author }).select('_id').lean()
  const ids = recipes.map((r) => r._id)
  const inMine = { recipe: { $in: ids } }
  const sinceMatch = { $match: { ...inMine, createdAt: { $gte: window.since } } }

  const [[totals], perRecipe, likesPerDay, viewsPerDay, ratings, topFans] = await Promise.all([
    Recipe.aggregate([
      { $match: { author } },
      {
        $group: {
          _id: null,
          recipes: { $sum: 1 },
          likes: { $sum: '$stats.likes' },
          views: { $sum: '$stats.views' },
          comments: { $sum: '$stats.comments' },
          ratingCount: { $sum: '$stats.ratingCount' },
          ratingPoints: { $sum: { $multiply: ['$stats.ratingAvg', '$stats.ratingCount'] } },
        },
      },
      {
        $project: {
          _id: 0,
          recipes: 1,
          likes: 1,
          views: 1,
          comments: 1,
          ratingCount: 1,
          ratingAvg: {
            $cond: [
              { $gt: ['$ratingCount', 0] },
              { $round: [{ $divide: ['$ratingPoints', '$ratingCount'] }, 2] },
              0,
            ],
          },
        },
      },
    ]),
    Recipe.aggregate([
      { $match: { author } },
      { $project: { title: 1, stats: 1, createdAt: 1 } },
      { $sort: { 'stats.likes': -1, 'stats.views': -1 } },
    ]),
    Like.aggregate([sinceMatch, ...byDay(window.tz)]),
    View.aggregate([sinceMatch, ...byDay(window.tz)]),
    Rating.aggregate([{ $match: inMine }, { $group: { _id: '$value', count: { $sum: 1 } } }]),
    // Users who have liked the most of this author's recipes.
    Like.aggregate([
      { $match: inMine },
      { $group: { _id: '$user', likes: { $sum: 1 } } },
      { $sort: { likes: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
          pipeline: [{ $project: { username: 1, displayName: 1 } }],
        },
      },
      { $unwind: '$user' },
      { $project: { _id: 0, user: 1, likes: 1 } },
    ]),
  ])

  return {
    window: { days: window.days, tz: window.tz },
    totals: totals ?? {
      recipes: 0,
      likes: 0,
      views: 0,
      comments: 0,
      ratingCount: 0,
      ratingAvg: 0,
    },
    perRecipe,
    likesPerDay: fillSeries(likesPerDay, window),
    viewsPerDay: fillSeries(viewsPerDay, window),
    ratingDistribution: ratingDistribution(ratings),
    topFans,
  }
}

// --- per-recipe ------------------------------------------------------------

// Only the recipe's author can see its analytics.
export async function recipeAnalytics(userId, recipeId, query = {}) {
  if (!mongoose.isValidObjectId(recipeId)) throw new HttpError(400, 'invalid id')
  const window = parseWindow(query)
  const recipe = await Recipe.findById(recipeId).select('title author stats createdAt').lean()
  if (!recipe) throw notFound('recipe')
  if (!recipe.author.equals(userId)) throw forbidden('only the author can view these analytics')
  const sinceMatch = { $match: { recipe: recipe._id, createdAt: { $gte: window.since } } }

  const [likesPerDay, viewsPerDay, commentsPerDay, ratings] = await Promise.all([
    Like.aggregate([sinceMatch, ...byDay(window.tz)]),
    View.aggregate([sinceMatch, ...byDay(window.tz)]),
    Comment.aggregate([sinceMatch, ...byDay(window.tz)]),
    Rating.aggregate([
      { $match: { recipe: recipe._id } },
      { $group: { _id: '$value', count: { $sum: 1 } } },
    ]),
  ])

  return {
    window: { days: window.days, tz: window.tz },
    recipe: {
      _id: recipe._id,
      title: recipe.title,
      stats: recipe.stats,
      createdAt: recipe.createdAt,
    },
    likesPerDay: fillSeries(likesPerDay, window),
    viewsPerDay: fillSeries(viewsPerDay, window),
    commentsPerDay: fillSeries(commentsPerDay, window),
    ratingDistribution: ratingDistribution(ratings),
  }
}
