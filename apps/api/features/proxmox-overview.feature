Feature: Read-only Proxmox overview for the dashboard
  One call returns the node, its guests, its storages, pool health and the UPS state.
  It only shows things, so every signed-in user may read it. It says plainly when the
  Proxmox connection is not configured instead of pretending.

  Scenario: a storage user may read the host overview
    Given I am signed in as "storage@bdd.local"
    And the Proxmox connection is not configured
    When I request the Proxmox overview
    Then the response status is 503
    And the error message mentions "CNET_STORAGE_PVE_HOST"

  Scenario: an anonymous visitor may not read the host overview
    When I request the Proxmox overview
    Then the response status is 401

  Scenario: the superuser gets a clear answer when Proxmox is not configured
    Given I am signed in as "super@bdd.local"
    And the Proxmox connection is not configured
    When I request the Proxmox overview
    Then the response status is 503
    And the error message mentions "CNET_STORAGE_PVE_HOST"

  Scenario: a storage user may read the node's longer history
    Given I am signed in as "storage@bdd.local"
    And the Proxmox connection is not configured
    When I request the Proxmox node history for the last "hour"
    Then the response status is 503
    And the error message mentions "CNET_STORAGE_PVE_HOST"

  Scenario: the node's longer history says when Proxmox is not configured
    Given I am signed in as "super@bdd.local"
    And the Proxmox connection is not configured
    When I request the Proxmox node history for the last "day"
    Then the response status is 503
    And the error message mentions "CNET_STORAGE_PVE_HOST"
