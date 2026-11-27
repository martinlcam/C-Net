import assert from "node:assert/strict"
import { Given, Then, When } from "@cucumber/cucumber"
import { belongsIn, newznabCategories, type TorrentCategory } from "../../src/torrents/categories"

type Release = { title: string; categories: { id: number }[] }
type TorrentWorld = { releases?: Release[]; asked?: number[]; shown?: string[] }

const numbers = (list: string) => list.split(",").map((n) => Number(n.trim()))

Given(
  /^an indexer returns "([^"]*)" filed under ([\d, ]+|nothing)$/,
  function (this: TorrentWorld, title: string, filed: string) {
    const ids = filed === "nothing" ? [] : numbers(filed)
    this.releases = [...(this.releases ?? []), { title, categories: ids.map((id) => ({ id })) }]
  }
)

When("I search torrents in the {string} category", function (this: TorrentWorld, name: string) {
  const category = name as TorrentCategory
  this.asked = newznabCategories(category)
  this.shown = (this.releases ?? []).filter((r) => belongsIn(category, r)).map((r) => r.title)
})

Then(
  /^the indexers are asked for categories ([\d, ]+)$/,
  function (this: TorrentWorld, list: string) {
    assert.deepEqual(this.asked, numbers(list))
  }
)

Then("the results are {string}", function (this: TorrentWorld, title: string) {
  assert.deepEqual(this.shown, [title])
})

Then("there are no results", function (this: TorrentWorld) {
  assert.deepEqual(this.shown, [])
})
