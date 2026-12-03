Feature: The Storage page is view-only for everyone but the owner
  Any signed-in user may look at the pools, bays and drive health. Only the owner may do
  anything to the server: scrub or change a pool, spin a drive down, blink a bay's light,
  or start and stop a container.

  Scenario Outline: a storage user may look at <what>
    Given I am signed in as "storage@bdd.local"
    When I request "<path>"
    Then the response status is not 401 or 403

    Examples:
      | what                   | path                          |
      | the bays               | /proxmox/storage/bays         |
      | the pools              | /proxmox/storage/pools        |
      | the live view token    | /proxmox/storage/live-token   |
      | the containers         | /proxmox/vms                  |

  Scenario Outline: a storage user may not <action>
    Given I am signed in as "storage@bdd.local"
    When I send "<path>" with <body>
    Then the response status is 403

    Examples:
      | action                  | path                          | body                                        |
      | scrub a pool            | /proxmox/storage/zpool        | {"action":"scrub","pool":"tank_main"}       |
      | spin a drive down       | /proxmox/storage/spindown     | {"pool":"cold_tank"}                        |
      | blink a bay light       | /proxmox/storage/locate       | {"serial":"ZA13JWVH","on":true}             |
      | start a container       | /proxmox/vms/110/start        | {"node":"proxbox"}                          |
      | stop a container        | /proxmox/vms/110/stop         | {"node":"proxbox"}                          |
      | shut down a container   | /proxmox/vms/110/shutdown     | {"node":"proxbox"}                          |
      | restart a container     | /proxmox/vms/110/restart      | {"node":"proxbox"}                          |

  Scenario: the owner is let through to scrub a pool
    Given I am signed in as "super@bdd.local"
    When I send "/proxmox/storage/zpool" with {"action":"scrub","pool":"tank_main"}
    Then the response status is not 401 or 403
