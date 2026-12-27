import { AisleOrientation, StorageUnitType } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdateStorageUnitMapDto {
  @IsOptional()
  @IsNumber()
  mapX?: number;

  @IsOptional()
  @IsNumber()
  mapY?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  mapW?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  mapH?: number;

  @IsOptional()
  @IsEnum(StorageUnitType)
  unitType?: StorageUnitType;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  aisleId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;
}

export class CreateAisleDto {
  @IsString()
  @IsNotEmpty()
  zoneLevelId!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsEnum(AisleOrientation)
  orientation!: AisleOrientation;
}

export class CreateStorageUnitDto {
  @IsString()
  @IsNotEmpty()
  aisleId!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(StorageUnitType)
  unitType?: StorageUnitType;
}

export class UpdateAisleMapDto {
  @IsOptional()
  @IsNumber()
  mapX?: number;

  @IsOptional()
  @IsNumber()
  mapY?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  mapW?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  mapH?: number;

  @IsOptional()
  @IsEnum(AisleOrientation)
  orientation?: AisleOrientation;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @IsOptional()
  @IsString()
  name?: string;
}

