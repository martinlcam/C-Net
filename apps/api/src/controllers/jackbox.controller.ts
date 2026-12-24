import type { AuthenticatedUser } from "@cnet/core"
import type { Request as ExpressRequest } from "express"
import { Body, Controller, Get, Post, Request, Route, Security, SuccessResponse } from "tsoa"
import { requireJackbox } from "../jackbox/runtime"
import type { JackboxStatus } from "../jackbox/service"

type StartBody = { pack: string }
type KickBody = { email: string }
type JoinResult = { seated: true; refreshMs: number }

const userOf = (req: ExpressRequest) => req.user as AuthenticatedUser

/**
 * The Jackbox shelf at jackbox.martin.cam (docs/jackbox.md). Every route answers 404 until
 * JACKBOX_CMD_SECRET and AUTH_COOKIE_DOMAIN are set. Any allowlisted account may start a pack
 * when the machine is idle; whoever started it, or the superuser, may stop it.
 */
@Route("jackbox")
@Security("jwt")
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

  /** POST /jackbox/join: take or refresh a seat; 409 "full" at the cap. */
  @Post("join")
  public async join(@Request() req: ExpressRequest): Promise<JoinResult> {
    return requireJackbox().join(userOf(req))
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
