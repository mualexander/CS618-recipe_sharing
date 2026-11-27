import { Link, useParams } from 'react-router'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { recipeAnalytics } from '../api/analytics.js'
import {
  SERIES,
  TimeSeriesChart,
  ColumnChart,
  StatTiles,
  WindowPicker,
} from '../components/Charts.jsx'
import { useDays, ratingText, fmt, Panel } from './AnalyticsPage.jsx'
import { FEATURES } from '../features.js'

export function RecipeAnalyticsPage() {
  const { id } = useParams()
  const [days, setDays] = useDays()
  const query = useQuery({
    queryKey: ['analytics', 'recipe', id, days],
    queryFn: () => recipeAnalytics(id, days),
    placeholderData: keepPreviousData,
    retry: (count, err) => ![403, 404].includes(err.status) && count < 2,
  })

  if (query.isPending) return <p className="muted">Loading…</p>
  if (query.isError) {
    const { status, message } = query.error
    return (
      <div className="empty">
        <p>
          {status === 403
            ? 'Only the author can see analytics for this recipe.'
            : status === 404
              ? 'This recipe does not exist or was deleted.'
              : message}
        </p>
        <Link to={status === 404 ? '/' : `/recipes/${id}`}>
          {status === 404 ? 'Back to recipes' : 'Back to the recipe'}
        </Link>
      </div>
    )
  }

  const { recipe, ...data } = query.data
  const { stats } = recipe
  const back = days === 30 ? '' : `?days=${days}`

  return (
    <>
      <div className="page-header analytics-header">
        <div>
          <p className="muted small breadcrumb">
            <Link to={`/analytics/me${back}`}>My analytics</Link> ›
          </p>
          <h1>{recipe.title}</h1>
          <Link to={`/recipes/${id}`}>View recipe</Link>
        </div>
        <WindowPicker days={days} onChange={setDays} />
      </div>
      <div className={query.isPlaceholderData ? 'analytics stale' : 'analytics'}>
        <StatTiles
          items={[
            { label: 'Views', value: fmt(stats.views) },
            { label: 'Likes', value: fmt(stats.likes) },
            FEATURES.ratings && {
              label: 'Average rating',
              value: ratingText(stats.ratingAvg, stats.ratingCount),
              note: `${fmt(stats.ratingCount)} ratings`,
            },
            { label: 'Comments', value: fmt(stats.comments) },
          ].filter(Boolean)}
        />
        <div className="panels">
          <Panel title={`Activity, last ${days} days`} wide>
            <TimeSeriesChart
              title="Views, likes, and comments per day"
              series={[
                { label: 'Views', color: SERIES[0], data: data.viewsPerDay },
                { label: 'Likes', color: SERIES[1], data: data.likesPerDay },
                { label: 'Comments', color: SERIES[2], data: data.commentsPerDay },
              ]}
            />
          </Panel>
          {FEATURES.ratings && (
            <Panel title="Ratings" note="All time">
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
          <Panel title="Engagement" note="All time" wide={!FEATURES.ratings}>
            <dl className="engagement">
              <div>
                <dt>Like rate</dt>
                <dd>{per(stats.likes, stats.views, 100)}%</dd>
                <span className="muted small">of views ended in a like</span>
              </div>
              <div>
                <dt>Comments per 100 views</dt>
                <dd>{per(stats.comments, stats.views, 100)}</dd>
              </div>
              <div>
                <dt>Shared</dt>
                <dd>
                  {new Date(recipe.createdAt).toLocaleDateString(undefined, {
                    dateStyle: 'medium',
                  })}
                </dd>
              </div>
            </dl>
          </Panel>
        </div>
      </div>
    </>
  )
}

// Ratio scaled to `scale`, one decimal place; a dash when there are no views yet.
const per = (n, views, scale) => (views ? Math.round((n / views) * scale * 10) / 10 : '–')
