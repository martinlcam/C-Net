import type { Meta, StoryObj } from "@storybook/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ContributionsGraph } from "../../app/(portfolio)/components/ContributionsGraph"

/* the graph fetches /api/github/contributions; the stories answer that
   request themselves with a made-up year so no server is needed */
/* weekdays are busier than weekends */
function fakeCount(weekday: number) {
  const busy = weekday > 0 && weekday < 6 ? 0.55 : 0.2
  return Math.random() < busy ? Math.floor(Math.random() ** 2 * 14) + 1 : 0
}

/* GitHub's five shades: none, then up to 2, 5, 9 and beyond */
function levelFor(count: number) {
  if (count === 0) return 0
  return 1 + [3, 6, 10].filter((floor) => count >= floor).length
}

function fakeYear() {
  const days = []
  const start = new Date()
  start.setDate(start.getDate() - 370)
  for (let i = 0; i <= 370; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    const count = fakeCount(d.getDay())
    days.push({ date: d.toISOString().slice(0, 10), count, level: levelFor(count) })
  }
  return { login: "storybook", total: days.reduce((sum, day) => sum + day.count, 0), days }
}

function withAnswer(status: number, body: unknown) {
  return (Story: () => React.ReactNode) => {
    const realFetch = window.fetch
    window.fetch = (input, init) =>
      String(input).endsWith("/api/github/contributions")
        ? Promise.resolve(new Response(JSON.stringify(body), { status }))
        : realFetch(input, init)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return (
      <QueryClientProvider client={client}>
        <div
          style={{
            position: "relative",
            width: 631,
            height: 190,
            background: "#fff",
            outline: "1px solid #161616",
          }}
        >
          <Story />
        </div>
      </QueryClientProvider>
    )
  }
}

const meta: Meta<typeof ContributionsGraph> = {
  title: "Portfolio/ContributionsGraph",
  component: ContributionsGraph,
  parameters: { layout: "centered" },
}

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  decorators: [withAnswer(200, fakeYear())],
}

export const Unavailable: Story = {
  decorators: [withAnswer(502, { error: "GitHub contributions unavailable" })],
}
