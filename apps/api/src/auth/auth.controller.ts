import { Body, Controller, Get, Headers, Ip, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(@Body() body: LoginDto, @Ip() ip?: string) {
    return this.authService.login(
      body.username,
      body.password,
      ip || 'unknown',
    );
  }

  @Get('session')
  session(@Headers('authorization') authHeader?: string) {
    return this.authService.getSession(authHeader);
  }
}
