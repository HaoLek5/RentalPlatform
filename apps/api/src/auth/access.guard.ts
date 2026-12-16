import { Injectable } from "@nestjs/common";
import { AuthGuard, PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { Database } from "../database";
import { accessKey, fail } from "./config";
import {
  jwtOptions,
  claims,
  unauthorized,
  type Principal,
} from "./session.service";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private db: Database) {
    super({
      ...jwtOptions,
      algorithms: ["HS256"],
      secretOrKey: accessKey,
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
    });
  }
  async validate(value: unknown): Promise<Principal> {
    const parsed = claims.safeParse(value);
    if (!parsed.success || parsed.data.kind !== "access") return unauthorized();
    const { sid, sub } = parsed.data;
    const session = await this.db.authSession.findFirst({
      where: {
        id: sid,
        userId: sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: {
          status: "ACTIVE",
          deletedAt: null,
          emailVerifiedAt: { not: null },
        },
      },
      select: { user: { select: { role: true } } },
    });
    if (!session) return unauthorized();
    return { id: sub, sid, role: session.user.role };
  }
}
@Injectable()
export class AccessGuard extends AuthGuard("jwt") {
  handleRequest<T>(err: unknown, user: T, info?: { name?: string }): T {
    if (err) throw err;
    if (!user) {
      if (info?.name === "TokenExpiredError")
        fail(401, "ACCESS_EXPIRED", "Mã truy cập đã hết hạn.");
      return unauthorized();
    }
    return user;
  }
}
