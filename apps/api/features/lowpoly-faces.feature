Feature: Low Poly Pets finds a pet's face on the box
  The browser sends a pet's photo, a worker finds its eyes and nose, and the browser collects
  the points once. Face jobs wait in the same queue as cut-outs.

  Background:
    Given I am a vault user
    And the cut-out queue is empty

  Scenario: a face is found and collected once
    When I send a pet photo to find its face
    Then the response status is 201
    And the face job is "waiting" with 0 photos ahead
    When the worker finds the face
    Then the face job is "done" and comes with the eyes and nose
    And asking for the face again finds nothing

  Scenario: a face job waits behind a cut-out
    When I send a pet photo to be cut out
    And I send a pet photo to find its face
    Then the face job is "waiting" with 1 photo ahead

  Scenario: a face job that fails says why
    When I send a pet photo to find its face
    And the worker fails with "the face model could not load"
    Then the face job is "failed" because "the face model could not load"

  Scenario: nobody else can collect my face
    When I send a pet photo to find its face
    And someone else asks for my face
    Then the response status is 404

  Scenario: a face job can't be collected as a cut-out
    When I send a pet photo to find its face
    And I ask for it as a cut-out
    Then the response status is 404

  Scenario: only pictures are checked for a face
    When I send a text file to find its face
    Then the response status is 415

  Scenario: a huge photo is refused for a face
    When I send a 16 MB photo to find its face
    Then the response status is 413
