https://keifurukawafunnych.com/games/bakusou-hamster/

# C-Net
A full-stack, self-hosted dashboard to monitor and manage a homelab environment, including VMs, containers, NAS storage, and popular services like Pi-hole, Plex, and Minecraft. Built with Next.js for the web app, a TypeScript API service, BullMQ workers, PostgreSQL for app data (auth, credentials, metrics snapshots, audit logs), and Redis for job queues.

[![CI](https://github.com/martinlcam/C-Net/actions/workflows/ci.yml/badge.svg)](https://github.com/martinlcam/C-Net/actions/workflows/ci.yml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fmartin.cam&label=martin.cam)](https://martin.cam)
[![License](https://img.shields.io/github/license/martinlcam/C-Net)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/martinlcam/C-Net)](https://github.com/martinlcam/C-Net/commits/main)
[![Commit activity](https://img.shields.io/github/commit-activity/m/martinlcam/C-Net)](https://github.com/martinlcam/C-Net/commits/main)
[![Maintainability](https://sonarcloud.io/api/project_badges/measure?project=martinlcam_C-Net&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=martinlcam_C-Net)
[![Lines of code](https://sonarcloud.io/api/project_badges/measure?project=martinlcam_C-Net&metric=ncloc)](https://sonarcloud.io/summary/new_code?id=martinlcam_C-Net)

![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-FF4438?logo=redis&logoColor=white)
![Proxmox](https://img.shields.io/badge/Proxmox-E57000?logo=proxmox&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Cloudflare-F38020?logo=cloudflare&logoColor=white)


Features:

- Real-time metrics and service health monitoring via WebSockets and REST API.
- Full control of Proxmox VMs/LXC containers and storage pools.
- Automated recurring tasks: backups, service checks, and metrics collection.
- Audit logging of all infrastructure changes for transparency and debugging.
- NAS integration for storage monitoring, snapshots, and media/library management.
- OAuth-based authentication and encrypted service credentials.

Learning Highlights:

- End-to-end full-stack development (frontend + backend + workers).
- Designing and building a custom server architecture to manage real infrastructure.
- Working with real APIs (Proxmox, TrueNAS) and orchestrating service communication.
- Asynchronous job scheduling and queue management with BullMQ.
- Real-time data streaming with WebSockets and frontend state management with Zustand + TanStack Query.
- Database design for metrics, audit logs, and service health tracking.
- Secure authentication flows with OAuth and encrypted credentials.
- Hands-on experience with deployment, containerization, and managing a self-hosted server environment.
"Is experiment torture? Lab rats also feel pain, yet their suffering creates knowledge. If the lessons learned today save lives in the future, then the ends justify my means."
