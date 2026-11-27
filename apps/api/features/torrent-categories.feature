Feature: Narrowing a torrent search to a category
  The torrent search asks every indexer at once, and some of those indexers carry adult
  releases. A search should be safe to run with someone looking over your shoulder unless
  adult results were asked for by name, and it should be possible to look for only movies,
  only TV and so on.

  Scenario: a search with no category asks for everything except adult
    When I search torrents in the "all" category
    Then the indexers are asked for categories 1000, 2000, 3000, 4000, 5000, 7000, 8000

  Scenario Outline: a category asks the indexers for its own kind only
    When I search torrents in the "<category>" category
    Then the indexers are asked for categories <numbers>

    Examples:
      | category | numbers    |
      | movies   | 2000       |
      | tv       | 5000       |
      | music    | 3000       |
      | games    | 1000, 4050 |
      | software | 4000       |
      | books    | 7000       |
      | adult    | 6000       |

  Scenario: adult releases are left out of an ordinary search
    Given an indexer returns "Big Buck Bunny 1080p" filed under 2000, 2040
    And an indexer returns "Something Else Entirely" filed under 6000, 6040
    When I search torrents in the "all" category
    Then the results are "Big Buck Bunny 1080p"

  Scenario: a release filed under both a normal and an adult category counts as adult
    Given an indexer returns "Mislabelled" filed under 2000, 6010
    When I search torrents in the "movies" category
    Then there are no results

  Scenario: the adult category shows only adult releases
    Given an indexer returns "Big Buck Bunny 1080p" filed under 2000, 2040
    And an indexer returns "Something Else Entirely" filed under 6000, 6040
    When I search torrents in the "adult" category
    Then the results are "Something Else Entirely"

  Scenario: a release the indexer did not categorise is treated as safe
    Given an indexer returns "No Category Given" filed under nothing
    When I search torrents in the "all" category
    Then the results are "No Category Given"
