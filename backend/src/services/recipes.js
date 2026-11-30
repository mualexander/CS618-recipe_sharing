import mongoose from 'mongoose'
import { Recipe, EDITABLE_RECIPE_FIELDS } from '../models/recipe.js'
import { Like, Rating, Comment, View } from '../models/social.js'
import { Notification } from '../models/notification.js'
import { PUBLIC_USER_FIELDS } from '../models/user.js'
import { HttpError, notFound, forbidden } from '../middleware/errors.js'
import { broadcast } from '../realtime.js'

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Each sort names its field and default direction. `order` (asc/desc) flips
// the main field only; ties always fall back to title A–Z, then newest first.
const SORTS = {
  likes: { field: 'stats.likes', dir: -1 },
  title: { field: 'title', dir: 1 },
  recent: { field: 'createdAt', dir: -1 },
  rating: { field: 'stats.ratingAvg', dir: -1 },
  views: { field: 'stats.views', dir: -1 },
}
// Older sort names, kept so existing links keep working.
const SORT_ALIASES = {
  newest: ['recent', 'desc'],
  oldest: ['recent', 'asc'],
  popular: ['likes', 'desc'],
}
// Case-insensitive ordering, so "apple pie" sorts next to "Apple tart".
export const TITLE_COLLATION = { locale: 'en', strength: 2 }

export function buildSort(sort, order) {
  // Object.hasOwn keeps names like "constructor" from matching built-ins.
  const [key, aliasOrder] = Object.hasOwn(SORT_ALIASES, sort) ? SORT_ALIASES[sort] : [sort]
  const { field, dir } = Object.hasOwn(SORTS, key) ? SORTS[key] : SORTS.recent
  const direction = order ?? aliasOrder
  const spec = { [field]: direction === 'asc' ? 1 : direction === 'desc' ? -1 : dir }
  if (field !== 'title') spec.title = 1
  if (field !== 'createdAt') spec.createdAt = -1
  spec._id = -1
  return spec
}

function pickEditable(data = {}) {
  const out = {}
  for (const key of EDITABLE_RECIPE_FIELDS) {
    if (data[key] !== undefined) out[key] = data[key]
  }
  if (Array.isArray(out.tags)) {
    out.tags = [...new Set(out.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))]
  }
  if (Array.isArray(out.ingredients)) {
    out.ingredients = out.ingredients
      .map((i) => (typeof i === 'string' ? { name: i } : i))
      .filter((i) => i && (i.name?.trim() || i.quantity?.trim()))
  }
  if (out.imageUrl === '') out.imageUrl = undefined
  return out
}

export async function listRecipes({
  author,
  tag,
  q,
  sort = 'recent',
  order,
  page = 1,
  limit = 12,
} = {}) {
  const filter = {}
  if (author) filter.author = author
  if (tag) filter.tags = String(tag).toLowerCase()
  if (q) {
    const rx = { $regex: escapeRegex(String(q)), $options: 'i' }
    filter.$or = [{ title: rx }, { tags: rx }, { 'ingredients.name': rx }]
  }

  const pageNum = Math.max(1, Number(page) || 1)
  const pageSize = Math.min(50, Math.max(1, Number(limit) || 12))

  const [items, total] = await Promise.all([
    Recipe.find(filter)
      .sort(buildSort(sort, order))
      .collation(TITLE_COLLATION)
      .skip((pageNum - 1) * pageSize)
      .limit(pageSize)
      .populate('author', PUBLIC_USER_FIELDS),
    Recipe.countDocuments(filter),
  ])

  return { items, total, page: pageNum, limit: pageSize, pages: Math.ceil(total / pageSize) }
}

// With a signed-in viewer, also reports whether they liked and how they rated it.
export async function getRecipe(id, viewerId) {
  const recipe = await Recipe.findById(id).populate('author', PUBLIC_USER_FIELDS)
  if (!recipe) throw notFound('recipe')

  const result = recipe.toJSON()
  if (viewerId) {
    const [liked, rating] = await Promise.all([
      Like.exists({ user: viewerId, recipe: id }),
      Rating.findOne({ user: viewerId, recipe: id }).select('value'),
    ])
    result.viewer = { liked: Boolean(liked), rating: rating?.value ?? null }
  }
  return result
}

export async function createRecipe(userId, data) {
  const recipe = await Recipe.create({ ...pickEditable(data), author: userId })
  await recipe.populate('author', PUBLIC_USER_FIELDS)
  // Sent to every connected client; carries what the popup needs so nobody
  // has to fetch the recipe just to announce it.
  broadcast('recipe:created', {
    recipeId: recipe._id,
    title: recipe.title,
    author: recipe.author,
  })
  return recipe
}

// Loads a recipe and confirms the caller owns it: 404 if missing, 403 if not theirs.
async function loadOwned(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'invalid id')
  const recipe = await Recipe.findById(id)
  if (!recipe) throw notFound('recipe')
  if (!recipe.author.equals(userId)) throw forbidden()
  return recipe
}

export async function updateRecipe(userId, id, data) {
  const recipe = await loadOwned(userId, id)
  recipe.set(pickEditable(data))
  await recipe.save()
  await recipe.populate('author', PUBLIC_USER_FIELDS)
  broadcast('recipe:updated', { recipeId: recipe._id })
  return recipe
}

export async function deleteRecipe(userId, id) {
  const recipe = await loadOwned(userId, id)
  await Promise.all([
    recipe.deleteOne(),
    Like.deleteMany({ recipe: id }),
    Rating.deleteMany({ recipe: id }),
    Comment.deleteMany({ recipe: id }),
    View.deleteMany({ recipe: id }),
    Notification.deleteMany({ recipe: id }),
  ])
  broadcast('recipe:deleted', { recipeId: id })
}
