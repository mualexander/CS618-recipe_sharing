import { Link, useParams, useSearchParams } from 'react-router'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { getUser } from '../api/users.js'
import { listRecipes } from '../api/recipes.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { RecipeGrid, Pagination } from '../components/RecipeGrid.jsx'
import { SortControls } from '../components/SortControls.jsx'
import { readSort, sortParams } from '../lib/sorting.js'

export function UserPage() {
  const { id } = useParams()
  const { user: me } = useAuth()
  // Sort and page live in the URL, like the main feed, so they survive reloads.
  const [params, setParams] = useSearchParams()
  const { sort, order } = readSort(params)
  const page = Number(params.get('page')) || 1
  const update = (changes) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  const isMe = me?.id === id

  const profile = useQuery({ queryKey: ['user', id], queryFn: () => getUser(id) })
  const recipes = useQuery({
    queryKey: ['recipes', { author: id, sort, order, page }],
    queryFn: () => listRecipes({ author: id, sort, order, page, limit: 12 }),
    placeholderData: keepPreviousData,
  })

  if (profile.isError) {
    return (
      <p className="error">
        {profile.error.status === 404 ? 'User not found.' : profile.error.message}
      </p>
    )
  }

  const name = profile.data?.displayName || (profile.data ? `@${profile.data.username}` : '')

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{isMe ? 'My recipes' : name}</h1>
          {profile.data && (
            <p className="muted">
              @{profile.data.username}
              {recipes.data &&
                ` · ${recipes.data.total} recipe${recipes.data.total === 1 ? '' : 's'}`}
            </p>
          )}
          {profile.data?.bio && <p>{profile.data.bio}</p>}
        </div>
        {isMe && (
          <Link to="/recipes/new" className="button">
            + New recipe
          </Link>
        )}
        {me && !isMe && profile.data && (
          <Link to={`/messages/${id}`} className="button secondary">
            Message
          </Link>
        )}
      </div>
      {recipes.data?.total > 1 && (
        <div className="toolbar">
          <SortControls
            sort={sort}
            order={order}
            onChange={(next) => update({ ...sortParams(next), page: '' })}
          />
        </div>
      )}
      <RecipeGrid
        query={recipes}
        empty={
          isMe ? (
            <p>
              You haven't shared any recipes yet.{' '}
              <Link to="/recipes/new">Create your first one.</Link>
            </p>
          ) : (
            <p>No recipes yet.</p>
          )
        }
      />
      <Pagination
        page={page}
        pages={recipes.data?.pages}
        onChange={(p) => update({ page: p > 1 ? String(p) : '' })}
      />
    </>
  )
}
