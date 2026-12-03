Feature: Low Poly Pets background removal runs on the box
  The browser sends a pet photo, a worker cuts the pet out, and the browser collects the
  cut-out once. Photos wait in one queue, so the page can say how many are ahead.

  Background:
    Given I am a vault user
    And the cut-out queue is empty

  Scenario: a photo is cut out and collected once
    When I send a pet photo to be cut out
    Then the response status is 201
    And the cut-out is "waiting" with 0 photos ahead
    When the worker cuts it out
    Then the cut-out is "done" and comes with the picture
    And asking for the cut-out again finds nothing

  Scenario: photos wait their turn
    When I send a pet photo to be cut out
    And I send another pet photo to be cut out
    Then the second cut-out is "waiting" with 1 photo ahead

  Scenario: a cut-out that fails says why
    When I send a pet photo to be cut out
    And the worker fails with "the model could not load"
    Then the cut-out is "failed" because "the model could not load"

  Scenario: nobody else can collect my cut-out
    When I send a pet photo to be cut out
    And someone else asks for my cut-out
    Then the response status is 404

  Scenario: only pictures are taken
    When I send a text file to be cut out
    Then the response status is 415

  Scenario: a huge photo is refused
    When I send a 16 MB photo to be cut out
    Then the response status is 413
