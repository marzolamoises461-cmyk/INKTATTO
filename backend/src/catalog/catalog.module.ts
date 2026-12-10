import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { TattooDesign } from './entities/tattoo-design.entity';
import { UserFavorite } from './entities/user-favorite.entity';

@Module({
  imports: [TypeOrmModule.forFeature([TattooDesign, UserFavorite])],
  controllers: [CatalogController],
  providers: [CatalogService, JwtAuthGuard, RolesGuard],
})
export class CatalogModule {}
