import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { AuthService } from './auth.service';

class LoginDto { @IsEmail() email: string; @IsString() @MinLength(1) password: string }
const COOKIE = 'refresh_token';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private cfg: ConfigService) {}

  private setCookie(res: Response, token: string) {
    const secure = this.cfg.get('COOKIE_SECURE') === 'true';
    res.cookie(COOKIE, token, {
      httpOnly: true, secure, sameSite: secure ? 'none' : 'lax',
      path: '/api/auth', maxAge: 7 * 24 * 3600 * 1000,
    });
  }

  @Public() @HttpCode(200) @Post('login')
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { refreshToken, ...rest } = await this.auth.login(dto.email, dto.password);
    this.setCookie(res, refreshToken);
    return rest;
  }

  @Public() @HttpCode(200) @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { refreshToken, ...rest } = await this.auth.refresh(req.cookies?.[COOKIE]);
    this.setCookie(res, refreshToken);
    return rest;
  }

  @HttpCode(200) @Post('logout')
  async logout(@CurrentUser() me: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(me.id);
    res.clearCookie(COOKIE, { path: '/api/auth' });
    return { ok: true };
  }

  @Get('me') me(@CurrentUser() me: AuthUser) { return me; }
}
