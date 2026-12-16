import { Injectable, CanActivate, ExecutionContext } from "@nestjs/common";
import type { Principal } from "../auth/session.service";
@Injectable()
export class OwnerGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    return (
      ctx.switchToHttp().getRequest<{ user: Principal }>().user.role === "USER"
    );
  }
}
