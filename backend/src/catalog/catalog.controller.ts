import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CatalogService } from './catalog.service';
import { CreateTattooDesignDto } from './dto/create-tattoo-design.dto';
import { UpdateTattooDesignDto } from './dto/update-tattoo-design.dto';
import { User } from '../user/entities/user.entity';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

@Controller('catalog')
@ApiTags('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  findPublished() {
    return this.catalog.findPublished();
  }

  @Get('favorites')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  findFavorites(@GetUser() user: User) {
    return this.catalog.findFavorites(user.id);
  }

  @Put('favorites/:slug')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT')
  toggleFavorite(@GetUser() user: User, @Param('slug') slug: string) {
    return this.catalog.toggleFavorite(user.id, slug);
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  findAll() {
    return this.catalog.findAll();
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  create(@Body() dto: CreateTattooDesignDto) {
    return this.catalog.create(dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTattooDesignDto) {
    return this.catalog.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.catalog.remove(id);
  }
}
