Feature: The network switch on the dashboard overview
  The Cisco SG300-28 between the router and proxbox has SNMP off, so the host agent reads its
  CLI over one long-lived SSH session (deploy/host/sg300-poll.py). Link state, CPU and uptime
  are read once a minute; the counters of the ports with a link every 15 seconds. The agent
  folds each poll into what it already knew and puts the result in every host frame, and the
  overview draws the switch and each port's throughput from it.

  Scenario: a full poll gives the switch, every port's link, and the linked ports' counters
    Given the switch answered a full poll
    When the host agent reads it
    Then the switch is an "SG300-28" named "switch0053a8" on firmware "1.4.11.5"
    And it has been up for 19066 seconds
    And its CPU was 13% over the last minute
    And it has 28 ports, of which gi1 and gi13 have a link
    And port gi13 is linked at 1000 Mb/s, full duplex
    And port gi2 has no link and no counters
    And port gi13 has received 181359889 bytes and sent 505630236 bytes, with 0 errors

  Scenario: a counters-only poll keeps what the last full poll said
    Given the switch answered a full poll
    And 15 seconds later it answered with port gi13's counters only, 1500000 bytes in later
    When the host agent reads both polls
    Then port gi13 has received 182859889 bytes
    And port gi1 is linked at 1000 Mb/s, full duplex
    And the switch reading is from the second poll

  Scenario: a counters-only poll before any full poll is not enough to draw the switch
    Given 15 seconds later it answered with port gi13's counters only, 1500000 bytes in later
    When the host agent reads it
    Then there is no switch reading yet

  Scenario: a port's error counters are added up
    Given the switch answered a full poll
    And port gi13's counters show 3 FCS errors and 2 symbol errors
    When the host agent reads it
    Then port gi13 has 5 errors

  Scenario: throughput is worked out between switch polls, not between host frames
    Given host frames every 2 seconds, carrying switch polls 15 seconds apart
    And port gi13 received 15000000 bytes and sent 3000000 bytes between the polls
    When the dashboard works out port gi13's throughput
    Then it has one reading: 1000000 bytes a second in and 200000 out

  Scenario: a counter that went backwards, after the switch restarted, reads as no traffic
    Given host frames every 2 seconds, carrying switch polls 15 seconds apart
    And port gi13's received bytes went from 900000 down to 1000 between the polls
    When the dashboard works out port gi13's throughput
    Then it has one reading: 0 bytes a second in and 0 out
