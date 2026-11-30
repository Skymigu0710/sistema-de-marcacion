-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "absenceAfterMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "deductAbsence" BOOLEAN NOT NULL DEFAULT true;
