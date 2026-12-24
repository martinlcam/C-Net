import type { AuthenticatedUser } from "@cnet/core"
import type { Request as ExpressRequest } from "express"
import { Body, Controller, Get, Post, Request, Route, Security, SuccessResponse } from "tsoa"
import { requireJackbox } from "../jackbox/runtime"
import type { JackboxStatus } from "../jackbox/service"
import { type JackboxRequest, signInClaims } from "../middleware/auth.middleware"

type StartBody = { pack: string }
type KickBody = { email: string }
/** Spelt out rather than imported, as JackboxStatus's state is, for tsoa. */
type JoinResult = { seated: true; refreshMs: number; ticket: string }

type HandoffResult = { code: string }

const userOf = (req: ExpressRequest) => req.user as AuthenticatedUser

/**
 * The main site's half of the shelf host's sign-in (docs/jackbox.md): signed in on martin.cam,
 * martin.cam/jackbox/go asks for a one-time code and posts it to the shelf host's
 * /jackbox/claim (jackbox/claim.ts), which sets the shelf session.
 */
@Route("jackbox")
@Security("jwt")
export class JackboxHandoffController extends Controller {
  /** POST /jackbox/handoff: a 30 s, single-use code for the shelf host. */
  @Post("handoff")
  public async handoff(@Request() req: ExpressRequest): Promise<HandoffResult> {
    return requireJackbox().handoff(userOf(req), signInClaims(req))
  }
}

/**
 * The Jackbox shelf at jackbox.martin.cam (docs/jackbox.md), signed in by its own shelf session
 * cookie, not the main sign-in. Every route answers 404 until JACKBOX_CMD_SECRET and
 * JACKBOX_SEAT_SECRET are set. Any allowlisted account may start a pack when the machine is
 * idle; whoever started it, or the superuser, may stop it.
 */
@Route("jackbox")
@Security("jackbox")
export class JackboxController extends Controller {
  /** GET /jackbox/status: the shelf polls this every 3 s. */
  @Get("status")
  public async status(@Request() req: ExpressRequest): Promise<JackboxStatus> {
    return requireJackbox().status(userOf(req))
  }

  /** POST /jackbox/start: load a pack. */
  @Post("start")
  public async start(
    @Request() req: ExpressRequest,
    @Body() body: StartBody
  ): Promise<JackboxStatus> {
    return requireJackbox().start(userOf(req), body.pack)
  }

  /** POST /jackbox/stop: eject. */
  @Post("stop")
  public async stop(@Request() req: ExpressRequest): Promise<JackboxStatus> {
    return requireJackbox().stop(userOf(req))
  }

  /** POST /jackbox/restart: stop and start the same pack. */
  @Post("restart")
  public async restart(@Request() req: ExpressRequest): Promise<JackboxStatus> {
    return requireJackbox().restart(userOf(req))
  }

  /**
   * POST /jackbox/join: take or refresh a seat; 409 "full" at the cap. The answer carries a
   * one-time ticket the shelf exchanges at the stream host for its seat cookie.
   */
  @Post("join")
  public async join(@Request() req: ExpressRequest): Promise<JoinResult> {
    return requireJackbox().join(userOf(req), (req as JackboxRequest).jackboxSignIn)
  }

  /** POST /jackbox/leave: give the seat back (the shelf sends it on pagehide). */
  @Post("leave")
  @SuccessResponse(204)
  public async leave(@Request() req: ExpressRequest): Promise<void> {
    await requireJackbox().leave(userOf(req))
    this.setStatus(204)
  }

  /**
   * POST /jackbox/kick: drop someone's seat and keep them out of this session (superuser). The
   * next heartbeat sends a recheck if their page may still be open.
   */
  @Post("kick")
  @SuccessResponse(204)
  public async kick(@Request() req: ExpressRequest, @Body() body: KickBody): Promise<void> {
    await requireJackbox().kick(userOf(req), body.email)
    this.setStatus(204)
  }

  /** POST /jackbox/unkick: let someone kicked from this session take a seat again (superuser). */
  @Post("unkick")
  @SuccessResponse(204)
  public async unkick(@Request() req: ExpressRequest, @Body() body: KickBody): Promise<void> {
    await requireJackbox().unkick(userOf(req), body.email)
    this.setStatus(204)
  }

  /** POST /jackbox/recheck: have every open page pass authz again (superuser). */
  @Post("recheck")
  @SuccessResponse(204)
  public async recheck(@Request() req: ExpressRequest): Promise<void> {
    await requireJackbox().recheck(userOf(req))
    this.setStatus(204)
  }
}
