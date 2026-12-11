import { createDb } from "@/lib/db"
import { and, count, countDistinct, desc, eq, getTableColumns, gt, lt, or, sql, type SQLWrapper } from "drizzle-orm"
import { NextResponse } from "next/server"
import { emails, messages } from "@/lib/schema"
import { encodeCursor, decodeCursor } from "@/lib/cursor"
import { getUserId } from "@/lib/apiKey"

export const runtime = "edge"

const PAGE_SIZE = 20

export async function GET(request: Request) {
  const userId = await getUserId()

  const { searchParams } = new URL(request.url)
  const cursor = searchParams.get('cursor')
  const search = searchParams.get('search')?.trim() || ''

  const db = createDb()

  try {
    const matchesSearch = (column: SQLWrapper) => sql`instr(lower(${column}), lower(${search})) > 0`
    const baseConditions = and(
      eq(emails.userId, userId!),
      gt(emails.expiresAt, new Date()),
      search ? or(
        matchesSearch(emails.address),
        matchesSearch(messages.subject),
        matchesSearch(messages.fromAddress),
        matchesSearch(messages.toAddress)
      ) : undefined
    )

    const messageJoin = eq(messages.emailId, emails.id)
    const countQuery = search
      ? db.select({ count: countDistinct(emails.id) }).from(emails).leftJoin(messages, messageJoin)
      : db.select({ count: count() }).from(emails)
    const [{ count: totalCount }] = await countQuery.where(baseConditions)

    const conditions = [baseConditions]

    if (cursor) {
      const { timestamp, id } = decodeCursor(cursor)
      conditions.push(
        or(
          lt(emails.createdAt, new Date(timestamp)),
          and(
            eq(emails.createdAt, new Date(timestamp)),
            lt(emails.id, id)
          )
        )
      )
    }

    const emailQuery = search
      ? db.selectDistinct(getTableColumns(emails)).from(emails).leftJoin(messages, messageJoin)
      : db.select().from(emails)
    const results = await emailQuery.where(and(...conditions))
      .orderBy(desc(emails.createdAt), desc(emails.id))
      .limit(PAGE_SIZE + 1)

    const hasMore = results.length > PAGE_SIZE
    const nextCursor = hasMore
      ? encodeCursor(
          results[PAGE_SIZE - 1].createdAt.getTime(),
          results[PAGE_SIZE - 1].id
        )
      : null
    const emailList = hasMore ? results.slice(0, PAGE_SIZE) : results

    return NextResponse.json({
      emails: emailList,
      nextCursor,
      total: totalCount
    })
  } catch (error) {
    console.error('Failed to fetch user emails:', error)
    return NextResponse.json(
      { error: "Failed to fetch emails" },
      { status: 500 }
    )
  }
}
