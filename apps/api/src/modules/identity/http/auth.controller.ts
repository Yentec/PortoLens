import { IncomingMessage, ServerResponse } from 'node:http';

import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import {
  forgotPasswordRequestSchema,
  resetPasswordRequestSchema,
  signInRequestSchema,
  signUpRequestSchema,
  verifyEmailRequestSchema,
} from '@portolens/contracts';

import { LimitAuthentication } from '../../platform/http/rate-limit.js';
import { createZodDto } from '../../platform/http/zod-dto.js';
import {
  Authentication,
  type AuthenticationClient,
  type SessionCookies,
} from '../application/authentication.js';

class SignUpBody extends createZodDto(signUpRequestSchema) {}

class VerifyEmailBody extends createZodDto(verifyEmailRequestSchema) {}

class ForgotPasswordBody extends createZodDto(forgotPasswordRequestSchema) {}

class ResetPasswordBody extends createZodDto(resetPasswordRequestSchema) {}

class SignInBody extends createZodDto(signInRequestSchema) {}

/**
 * Accounts and sessions (ADR 0033). No `Idempotency-Key`: these routes act in no workspace, and
 * sending one of these requests again is harmless (ADR 0023).
 */
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authentication: Authentication) {}

  /** 202: what follows is in the email, which depends on whether the address has an account. */
  @Post('sign-up')
  @LimitAuthentication()
  @HttpCode(HttpStatus.ACCEPTED)
  async signUp(@Body() credentials: SignUpBody): Promise<void> {
    await this.authentication.signUp(credentials);
  }

  @Post('verify-email')
  @LimitAuthentication()
  @HttpCode(HttpStatus.NO_CONTENT)
  async verifyEmail(
    @Body() confirmation: VerifyEmailBody,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    setCookies(response, await this.authentication.confirmEmail(confirmation, clientOf(request)));
  }

  /** 202: an email follows, if the address has an account. */
  @Post('forgot-password')
  @LimitAuthentication()
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(@Body() request: ForgotPasswordBody): Promise<void> {
    await this.authentication.forgotPassword(request);
  }

  /** Opens no session: the user signs in with the new password. */
  @Post('reset-password')
  @LimitAuthentication()
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(@Body() request: ResetPasswordBody): Promise<void> {
    await this.authentication.resetPassword(request);
  }

  @Post('sign-in')
  @LimitAuthentication()
  @HttpCode(HttpStatus.NO_CONTENT)
  async signIn(
    @Body() credentials: SignInBody,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    setCookies(response, await this.authentication.signIn(credentials, clientOf(request)));
  }

  /** Succeeds without a session too: the user wants to be signed out, and is. */
  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  async signOut(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    setCookies(response, await this.authentication.signOut(clientOf(request)));
  }
}

/** `ip` is the address that the rate limit counts too: Express follows `trust proxy` (ADR 0026). */
function clientOf(request: IncomingMessage & { ip?: string }): AuthenticationClient {
  return {
    address: request.ip,
    userAgent: request.headers['user-agent'],
    cookie: request.headers.cookie,
  };
}

function setCookies(response: ServerResponse, cookies: SessionCookies): void {
  response.setHeader('Set-Cookie', cookies);
}
