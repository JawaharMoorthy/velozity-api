/*
  Warnings:

  - Added the required column `hashTimestamp` to the `AuditLog` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "hashTimestamp" TEXT NOT NULL;
