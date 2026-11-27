import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRecipe, deleteRecipe } from '../api/recipes.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { RecipeImage } from '../components/RecipeImage.jsx'
import { LikeButton, RatingControl } from '../components/SocialBar.jsx'
import { Comments } from '../components/Comments.jsx'
import { useRecipeRoom } from '../socket.jsx'
import { trackView } from '../api/analytics.js'
import { FEATURES } from '../features.js'

// Remembers recent views so remounts (and React's dev double-render) don't
// count twice. The server also ignores repeat views by the same user.
const recentViews = new Map()
function useTrackView(id) {
  useEffect(() => {
    const last = recentViews.get(id)
    if (last && Date.now() - last < 60_000) return
    recentViews.set(id, Date.now())
    trackView(id).catch(() => {})
  }, [id])
}

const formatDate = (d) => new Date(d).toLocaleDateString(undefined, { dateStyle: 'medium' })

export function RecipePage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  useRecipeRoom(id)
  useTrackView(id)

  const {
    data: recipe,
    isPending,
    isError,
    error,
  } = useQuery({
    queryKey: ['recipe', id],
    queryFn: () => getRecipe(id),
  })

  const remove = useMutation({
    mutationFn: () => deleteRecipe(id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['recipe', id] })
      queryClient.invalidateQueries({ queryKey: ['recipes'] })
      navigate(user ? `/users/${user.id}` : '/')
    },
  })

  if (isPending) return <p className="muted">Loading…</p>
  if (isError) {
    return (
      <div className="empty">
        <p>{error.status === 404 ? 'This recipe does not exist or was deleted.' : error.message}</p>
        <Link to="/">Back to recipes</Link>
      </div>
    )
  }

  const isOwner = user?.id === recipe.author?._id
  const handleDelete = () => {
    if (window.confirm(`Delete "${recipe.title}"? This cannot be undone.`)) remove.mutate()
  }

  return (
    <article className="recipe-detail">
      <RecipeImage src={recipe.imageUrl} alt={recipe.title} className="hero" />

      <header className="recipe-detail-header">
        <div>
          <h1>{recipe.title}</h1>
          <p className="muted">
            by{' '}
            <Link to={`/users/${recipe.author._id}`}>
              {recipe.author.displayName || `@${recipe.author.username}`}
            </Link>{' '}
            · {formatDate(recipe.createdAt)}
            {recipe.updatedAt !== recipe.createdAt && ` · edited ${formatDate(recipe.updatedAt)}`}
            {' · '}
            {recipe.stats?.views ?? 0} view{recipe.stats?.views === 1 ? '' : 's'}
          </p>
        </div>
        {isOwner && (
          <div className="owner-actions">
            <Link to={`/recipes/${id}/analytics`} className="button secondary">
              Analytics
            </Link>
            <Link to={`/recipes/${id}/edit`} className="button secondary">
              Edit
            </Link>
            <button className="danger" onClick={handleDelete} disabled={remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        )}
      </header>
      {remove.isError && <p className="error">{remove.error.message}</p>}

      <div className="social-bar">
        <LikeButton recipe={recipe} signedIn={Boolean(user)} />
        {FEATURES.ratings && (
          <RatingControl recipe={recipe} signedIn={Boolean(user)} isOwner={isOwner} />
        )}
      </div>

      {recipe.description && <p className="lead">{recipe.description}</p>}
      {recipe.tags?.length > 0 && (
        <ul className="tags">
          {recipe.tags.map((t) => (
            <li key={t}>
              <Link to={`/?tag=${encodeURIComponent(t)}`}>{t}</Link>
            </li>
          ))}
        </ul>
      )}

      <div className="recipe-columns">
        <section>
          <h2>Ingredients</h2>
          <ul className="ingredient-list">
            {recipe.ingredients.map((i, idx) => (
              <li key={idx}>
                {i.quantity && <span className="qty">{i.quantity}</span>} {i.name}
              </li>
            ))}
          </ul>
        </section>
        {recipe.instructions && (
          <section>
            <h2>Instructions</h2>
            <div className="instructions">{recipe.instructions}</div>
          </section>
        )}
      </div>

      <Comments recipeId={id} />
    </article>
  )
}
