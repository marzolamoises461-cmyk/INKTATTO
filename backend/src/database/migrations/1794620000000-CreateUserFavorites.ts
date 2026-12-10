import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserFavorites1794620000000 implements MigrationInterface {
  name = 'CreateUserFavorites1794620000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("CREATE TABLE IF NOT EXISTS user_favorites (id INT NOT NULL AUTO_INCREMENT, user_id INT NOT NULL, design_slug VARCHAR(190) NOT NULL, created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (id), UNIQUE KEY UQ_user_favorite (user_id, design_slug), KEY IDX_user_favorites_user_id (user_id), CONSTRAINT FK_user_favorites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB");
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS user_favorites');
  }
}
