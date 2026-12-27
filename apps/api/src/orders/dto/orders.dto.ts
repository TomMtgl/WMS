import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrderStatus, QualityStatus } from '@wms/shared';

export class CreateOrderItemDto {
  @IsString()
  @IsNotEmpty()
  supplyId!: string;

  @IsNumber()
  @IsPositive()
  quantity!: number;
}

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  lineId!: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  multiplier?: number;

  @IsOptional()
  @IsBoolean()
  isPartial?: boolean;

  @IsOptional()
  @IsString()
  createdByUserId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items?: CreateOrderItemDto[];
}

export class TransitionOrderDto {
  @IsEnum(OrderStatus)
  status!: OrderStatus;
}

export class AllocationInputDto {
  @IsString()
  @IsNotEmpty()
  locationShelfId!: string;

  @IsNumber()
  @Min(0)
  quantity!: number;
}

export class ArmadoRollDto {
  @IsInt()
  @Min(1)
  rollIndex!: number;

  @IsNumber()
  @Min(0)
  armadoVal!: number;
}

export class ArmadoItemDto {
  @IsString()
  @IsNotEmpty()
  orderItemId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveredQuantity?: number;

  @IsOptional()
  @IsString()
  pickLocationShelfId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationInputDto)
  allocations?: AllocationInputDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ArmadoRollDto)
  rolls?: ArmadoRollDto[];
}

export class UpdateArmadoDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ArmadoItemDto)
  items!: ArmadoItemDto[];
}

export class DepotRollDto {
  @IsInt()
  @Min(1)
  rollIndex!: number;

  @IsNumber()
  @Min(0)
  depotReviewVal!: number;
}

export class DepotItemDto {
  @IsString()
  @IsNotEmpty()
  orderItemId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depotReviewQuantity?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DepotRollDto)
  rolls?: DepotRollDto[];
}

export class UpdateDepotReviewDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DepotItemDto)
  items!: DepotItemDto[];
}

export class LineControlRollDto {
  @IsInt()
  @Min(1)
  rollIndex!: number;

  @IsNumber()
  @Min(0)
  lineControlVal!: number;
}

export class LineControlItemDto {
  @IsString()
  @IsNotEmpty()
  orderItemId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  finalLineControlQuantity?: number;

  @IsOptional()
  @IsEnum(QualityStatus)
  qualityStatus?: QualityStatus;

  @IsOptional()
  @IsString()
  observations?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LineControlRollDto)
  rolls?: LineControlRollDto[];
}

export class UpdateLineControlDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LineControlItemDto)
  items!: LineControlItemDto[];
}

