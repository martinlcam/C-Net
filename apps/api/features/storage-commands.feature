Feature: Storage commands that are slow to finish
  Scrubbing, offlining and replacing all wait on the pool, and a busy pool can take a
  minute to answer. The Storage page should say what is really happening: the command was
  taken and is still applying, the agent is busy, or the agent is gone. It should never
  report a scrub that started as a failure.

  Scenario: a command that finishes quickly reports its result
    Given a host command that takes 20 ms and prints "scrub started"
    When the agent waits up to 500 ms for it
    Then the agent has the result "scrub started"

  Scenario: a command still running when the wait is over is reported as still applying
    Given a host command that takes 400 ms and prints "scrub started"
    When the agent waits up to 50 ms for it
    Then the agent reports it as still applying
    And the command goes on to finish with "scrub started"

  Scenario: a command that cannot be stopped does not hold the agent up
    Given a host command that takes 5000 ms and prints "never"
    When the agent gives it 100 ms to finish
    Then the agent is told it timed out within 1000 ms

  Scenario: no reply from an agent that is still reporting reads as busy, not down
    When no reply comes from an agent that is still reporting
    Then the message says the agent is "busy"
    And the message says the command "may still be applying"

  Scenario: no reply from an agent that has stopped reporting says so
    When no reply comes from an agent that has stopped reporting
    Then the message says the agent is "not reporting"
