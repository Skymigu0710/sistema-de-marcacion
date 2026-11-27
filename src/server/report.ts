import "server-only";
import type { Company } from "@prisma/client";
import { summarizeEmployee, type EmployeeSummary } from "@/domain/payroll";
import type { DayResult } from "@/domain/schedule";
import { daysInMonth } from "@/lib/time";
import { evaluateEntries, toDomainShift } from "./clock";
import { prisma } from "./db";

export type ReportRow = {
  employeeId: string;
  name: string;
  shiftName: string;
  monthlySalaryCents: number;
  daysWorked: number;
  pendingOvertimeMinutes: number;
  summary: EmployeeSummary;
};

const pad = (n: number) => String(n).padStart(2, "0");

export async function buildReport(company: Company, year: number, month: number): Promise<ReportRow[]> {
  const from = `${year}-${pad(month)}-01`;
  const to = `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`;
  const range = { gte: from, lte: to };

  const [employees, entries, overtime] = await Promise.all([
    prisma.employee.findMany({ where: { companyId: company.id }, include: { shift: true }, orderBy: { name: "asc" } }),
    prisma.timeEntry.findMany({ where: { companyId: company.id, workDate: range } }),
    prisma.overtimeRecord.findMany({ where: { companyId: company.id, date: range } }),
  ]);

  return employees
    .filter((e) => e.active || entries.some((x) => x.employeeId === e.id))
    .map((emp) => {
      const shift = toDomainShift(emp.shift);
      const mine = entries.filter((x) => x.employeeId === emp.id);
      const byDate = new Map<string, typeof mine>();
      for (const x of mine) byDate.set(x.workDate, [...(byDate.get(x.workDate) ?? []), x]);

      const days: DayResult[] = [];
      for (const [date, list] of byDate) {
        const d = evaluateEntries(shift, company.timezone, date, list);
        if (d) days.push(d);
      }
      const ot = overtime.filter((o) => o.employeeId === emp.id);
      const approved = ot.filter((o) => o.status === "APPROVED").reduce((a, o) => a + o.minutes, 0);
      const pending = ot.filter((o) => o.status === "PENDING").reduce((a, o) => a + o.minutes, 0);

      return {
        employeeId: emp.id,
        name: emp.name,
        shiftName: emp.shift.name,
        monthlySalaryCents: emp.monthlySalaryCents,
        daysWorked: days.length,
        pendingOvertimeMinutes: pending,
        summary: summarizeEmployee({
          shift,
          monthlySalaryCents: emp.monthlySalaryCents,
          days,
          approvedOvertimeMinutes: approved,
          config: {
            daysBaseMode: company.daysBaseMode,
            deductLate: company.deductLate,
            deductEarlyLeave: company.deductEarlyLeave,
            deductFlexShortfall: company.deductFlexShortfall,
            overtimeMultiplierPercent: company.overtimeMultiplierPercent,
          },
          year,
          month,
        }),
      };
    });
}
