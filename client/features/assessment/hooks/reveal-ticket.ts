const tickets = new Set<string>();

export function issueRevealTicket(resultId: string): void {
  tickets.add(resultId);
}

export function hasRevealTicket(resultId: string): boolean {
  return tickets.has(resultId);
}

export function takeRevealTicket(resultId: string): boolean {
  return tickets.delete(resultId);
}
