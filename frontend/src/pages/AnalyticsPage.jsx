import { Link, NavLink, useSearchParams } from 'react-router'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { siteAnalytics, myAnalytics } from '../api/analytics.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { displayName } from '../lib/format.js'
import { FEATURES } from '../features.js'
import {
  SERIES,
  WINDOWS,
  TimeSeriesChart,
  ColumnChart,
  RankingChart,
  StatTiles,
  WindowPicker,
} from '../components/Charts.jsx'

export const fmt = (n) => Number(n ?? 0).toLocaleString()
export const ratingText = (avg, count) => (count ? `${avg.toFixed(1)} ★` : '–')

// The time range lives in the URL (?days=) so a view can be shared or reloaded.
export function useDays() {
  const [params, setParams] = useSearchParams()
  const n = Number(params.get('days'))
  const days = WINDOWS.includes(n) ? n : 30
  const setDays = (d) => setParams(d === 30 ? {} : { days: String(d) }, { replace: true })
  return [days, setDays]
}

function Header({ days, setDays }) {
  const { user } = useAuth()
  const query = days === 30 ? '' : `?days=${days}`
  return (
    <div className="page-header analytics-header">
      <div>
        <h1>Analytics</h1>
        <nav className="tabs" aria-label="Analytics views">
          <NavLink to={`/analytics${query}`} end>
            Whole site
          </NavLink>
          {user && <NavLink to={`/analytics/me${query}`}>My recipes</NavLink>}
        </nav>
      </div>
      <WindowPicker days={days} onChange={setDays} />
    </div>
  )
}

export function Panel({ title, note, children, wide }) {
  return (
    <section className={`panel${wide ? ' wide' : ''}`}>
      <h2>{title}</h2>
      {note && <p className="muted small panel-note">{note}</p>}
      {children}
    </section>
  )
}

// Ranked recipes with a link to each; value is what the list is ranked by.
function RecipeRanking({ rows, value, empty }) {
  if (!rows.length) return <p className="muted">{empty}</p>
  return (
    <ol className="rank-list">
      {rows.map((r) => (
        <li key={r.recipe._id}>
          <Link to={`/recipes/${r.recipe._id}`}>{r.recipe.title}</Link>
          <span className="muted small">by {displayName(r.recipe.author)}</span>
          <span className="rank-value">{value(r)}</span>
        </li>
      ))}
    </ol>
  )
}

function useAnalytics(key, fn, days, enabled = true) {
  return useQuery({
    queryKey: ['analytics', key, days],
    queryFn: () => fn(days),
    placeholderData: keepPreviousData,
    enabled,
  })
}

function Status({ query }) {
  if (query.isPending) return <p className="muted">Loading…</p>
  if (query.isError) return <p className="error">{query.error.message}</p>
  return null
}

export function SiteAnalyticsPage() {
  const [days, setDays] = useDays()
  const query = useAnalytics('site', siteAnalytics, days)
  const data = query.data

  return (
    <>
      <Header days={days} setDays={setDays} />
      <Status query={query} />
      {data && (
        <div className={query.isPlaceholderData ? 'analytics stale' : 'analytics'}>
          <StatTiles
            items={[
              { label: 'Recipes', value: fmt(data.totals.recipes) },
              { label: 'Cooks', value: fmt(data.totals.users) },
              { label: 'Likes', value: fmt(data.totals.likes) },
              FEATURES.ratings && { label: 'Ratings', value: fmt(data.totals.ratings) },
              { label: 'Comments', value: fmt(data.totals.comments) },
            ].filter(Boolean)}
          />
          <div className="panels">
            <Panel title={`Activity, last ${days} days`} wide>
              <TimeSeriesChart
                title="Likes, comments, and new recipes per day"
                series={[
                  { label: 'Likes', color: SERIES[0], data: data.activity.likes },
                  { label: 'Comments', color: SERIES[1], data: data.activity.comments },
                  { label: 'New recipes', color: SERIES[2], data: data.activity.recipes },
                ]}
              />
            </Panel>
            <Panel title="Trending" note={`Most likes in the last ${days} days`}>
              <RecipeRanking
                rows={data.trending}
                value={(r) => `♥ ${fmt(r.likes)}`}
                empty="No likes in this period yet."
              />
            </Panel>
            <Panel title="Most liked" note="All time">
              <RecipeRanking
                rows={data.topLiked}
                value={(r) => `♥ ${fmt(r.likes)}`}
                empty="No likes yet."
              />
            </Panel>
            {FEATURES.ratings && (
              <Panel title="Top rated" note="Highest average, at least 2 ratings">
                <RecipeRanking
                  rows={data.topRated}
                  value={(r) => `${r.avg.toFixed(1)} ★ (${r.count})`}
                  empty="No recipe has 2 ratings yet."
                />
              </Panel>
            )}
            <Panel
              title="Top cooks"
              note="Total likes across their recipes"
              wide={!FEATURES.ratings}
            >
              {data.topAuthors.length ? (
                <RankingChart
                  title="Likes received per cook"
                  valueLabel="Likes"
                  data={data.topAuthors.map((a) => ({
                    label: displayName(a.author),
                    value: a.likes,
                  }))}
                />
              ) : (
                <p className="muted">No recipes yet.</p>
              )}
            </Panel>
            <Panel title="Popular tags" note="Number of recipes with each tag" wide>
              {data.popularTags.length ? (
                <RankingChart
                  title="Recipes per tag"
                  valueLabel="Recipes"
                  color={SERIES[2]}
                  data={data.popularTags.map((t) => ({ label: t.tag, value: t.count }))}
                />
              ) : (
                <p className="muted">No tags yet.</p>
              )}
            </Panel>
          </div>
        </div>
      )}
    </>
  )
}

export function MyAnalyticsPage() {
  const [days, setDays] = useDays()
  const query = useAnalytics('me', myAnalytics, days)
  const data = query.data

  return (
    <>
      <Header days={days} setDays={setDays} />
      <Status query={query} />
      {data && data.totals.recipes === 0 && (
        <div className="empty">
          <p>You haven't shared any recipes yet, so there's nothing to measure.</p>
          <Link to="/recipes/new">Share your first recipe</Link>
        </div>
      )}
      {data && data.totals.recipes > 0 && (
        <div className={query.isPlaceholderData ? 'analytics stale' : 'analytics'}>
          <StatTiles
            items={[
              { label: 'Recipes', value: fmt(data.totals.recipes) },
              { label: 'Views', value: fmt(data.totals.views) },
              { label: 'Likes', value: fmt(data.totals.likes) },
              FEATURES.ratings && {
                label: 'Average rating',
                value: ratingText(data.totals.ratingAvg, data.totals.ratingCount),
                note: `${fmt(data.totals.ratingCount)} ratings`,
              },
              { label: 'Comments', value: fmt(data.totals.comments) },
            ].filter(Boolean)}
          />
          <div className="panels">
            <Panel title={`Views and likes, last ${days} days`} wide>
              <TimeSeriesChart
                title="Views and likes per day on your recipes"
                series={[
                  { label: 'Views', color: SERIES[0], data: data.viewsPerDay },
                  { label: 'Likes', color: SERIES[1], data: data.likesPerDay },
                ]}
              />
            </Panel>
            {FEATURES.ratings && (
              <Panel title="Ratings received" note="All time, across your recipes">
                <ColumnChart
                  title="Number of ratings at each star value"
                  valueLabel="Ratings"
                  data={data.ratingDistribution.map((d) => ({
                    label: `${d.value} ★`,
                    value: d.count,
                  }))}
                />
              </Panel>
            )}
            <Panel
              title="Biggest fans"
              note="People who liked the most of your recipes"
              wide={!FEATURES.ratings}
            >
              {data.topFans.length ? (
                <ol className="rank-list">
                  {data.topFans.map((f) => (
                    <li key={f.user._id}>
                      <Link to={`/users/${f.user._id}`}>{displayName(f.user)}</Link>
                      <span className="rank-value">
                        ♥ {f.likes} recipe{f.likes === 1 ? '' : 's'}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted">No likes yet.</p>
              )}
            </Panel>
            <Panel title="Your recipes" wide>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Recipe</th>
                      <th scope="col">Views</th>
                      <th scope="col">Likes</th>
                      {FEATURES.ratings && <th scope="col">Rating</th>}
                      <th scope="col">Comments</th>
                      <th scope="col">
                        <span className="visually-hidden">Details</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.perRecipe.map((r) => (
                      <tr key={r._id}>
                        <th scope="row">
                          <Link to={`/recipes/${r._id}`}>{r.title}</Link>
                        </th>
                        <td>{fmt(r.stats.views)}</td>
                        <td>{fmt(r.stats.likes)}</td>
                        {FEATURES.ratings && (
                          <td>
                            {ratingText(r.stats.ratingAvg, r.stats.ratingCount)}
                            {r.stats.ratingCount > 0 && (
                              <span className="muted small"> ({r.stats.ratingCount})</span>
                            )}
                          </td>
                        )}
                        <td>{fmt(r.stats.comments)}</td>
                        <td>
                          <Link
                            to={`/recipes/${r._id}/analytics${days === 30 ? '' : `?days=${days}`}`}
                          >
                            Details
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </>
  )
}
