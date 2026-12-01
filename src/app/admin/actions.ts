"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { runTick } from "@/lib/ingest/run";

// Server actions are only reachable from /admin pages, which middleware protects.
export async function runNow() {
  await runTick({ trigger: "admin", force: true });
  revalidatePath("/admin");
}

export async function reviewSummary(form: FormData) {
  const id = String(form.get("id")), decision = String(form.get("decision"));
  if (!["APPROVED", "REJECTED"].includes(decision)) return;
  await prisma.article.update({ where: { id }, data: { summaryStatus: decision as "APPROVED" | "REJECTED" } });
  await prisma.auditLog.create({ data: { actor: "admin", action: `summary.${decision.toLowerCase()}`, entity: "Article", entityId: id } });
  revalidatePath("/admin");
}

export async function hideArticle(form: FormData) {
  const id = String(form.get("id"));
  await prisma.article.update({ where: { id }, data: { hidden: true } });
  await prisma.auditLog.create({ data: { actor: "admin", action: "article.hide", entity: "Article", entityId: id } });
  revalidatePath("/admin");
}
