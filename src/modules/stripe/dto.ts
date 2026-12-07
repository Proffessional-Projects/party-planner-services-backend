import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from "class-validator";


export class MakePaymentForCustomerDto {
    @ApiProperty({ type: "string", required: true })
    @IsString() @IsNotEmpty()
    userId: string;

    @ApiProperty({ type: "number", required: true })
    @IsNumber() @IsNotEmpty() @Min(1)
    amount: number;

    @ApiProperty({ type: "string", required: true })
    @IsString() @IsNotEmpty()
    paymentMethodId: string;
}

export class DeleteCustomerPaymentMethod {
    @ApiProperty({ type: "string", required: true })
    @IsString() @IsNotEmpty()
    paymentMethodId: string
}

export class GetCustomerTransactions {
    @ApiProperty({ type: "number", required: false })
    @IsNumber() @IsOptional() @Min(1)
    limit?: number

    @ApiProperty({ type: "string", required: false })
    @IsString() @IsOptional()
    nextToken?: string
}