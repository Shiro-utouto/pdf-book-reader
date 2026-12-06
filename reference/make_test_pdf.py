from reportlab.pdfgen import canvas
c=canvas.Canvas('book.pdf')
for i in range(1,13):
    c.bookmarkPage(f"p{i}")
    if i in (1,4,8): c.addOutlineEntry(f"Chapter at page {i}", f"p{i}", level=0)
    c.setFont("Helvetica-Bold",24); c.drawString(72,760,f"Page {i} heading")
    c.setFont("Helvetica",13)
    for j in range(20): c.drawString(72,720-j*22,f"Line {j+1} of page {i}: pharmacology kinetics receptor binding sample text.")
    c.showPage()
c.save()
