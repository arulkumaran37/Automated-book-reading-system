// src/scanner/StorageService.js
//
// Keeps the exact same localStorage key formats as the original
// implementation so nothing downstream (library page, reader page) breaks.

export function getUsername() {
  try {
    return (window?.localStorage?.getItem("username") || "guest").toString();
  } catch {
    return "guest";
  }
}

export function saveScannedBook(book, username = getUsername()) {
  const booksKey = `uploadedBooks_${username}`;
  const continueKey = `continueReading_${username}`;

  const existing = JSON.parse(localStorage.getItem(booksKey) || "[]");
  existing.unshift(book);
  localStorage.setItem(booksKey, JSON.stringify(existing));
  localStorage.setItem(continueKey, book.id);

  return book;
}
