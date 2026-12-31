"""生成可在桌面浏览器和安卓文件选择器中使用的测试书籍。"""

import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def make_txt(target):
    paragraphs = [
        '青石桥上落着晨雾，河水从柳树下慢慢流过。沿岸的人们推开木窗，互相问候。',
        '一盏灯照亮桌上的书页。雨过天晴，孩子们带着地图走进树林，他们在山脚看见一间小屋。',
        '这里的短句是为阅读测试写的。每一页记录不同的地方，夜里还能听到远处的风声。',
    ]
    sections = ['山林读记']
    for number in '一二三四五六':
        sections.append(f'第{number}章 河边的路')
        sections.extend(paragraphs * 12)
    target.write_text('\n\n'.join(sections), encoding='utf-8', newline='\n')


def make_pdf(target):
    # 用标准 Helvetica 生成八个独立的可搜索文字页，按字节计算交叉引用偏移。
    pages = 8
    objects = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        f'<< /Type /Pages /Count {pages} /Kids [{" ".join(f"{4 + i * 2} 0 R" for i in range(pages))}] >>'.encode(),
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    for index in range(pages):
        contents = 5 + index * 2
        objects.append(
            f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 440 625] /Resources << /Font << /F1 3 0 R >> >> /Contents {contents} 0 R >>'.encode()
        )
        text = f'BT /F1 20 Tf 50 560 Td (Folio PDF page {index + 1:02d}) Tj /F1 12 Tf'
        for row in range(18):
            text += f' 0 -22 Td (A field note for page {index + 1}, line {row + 1}.) Tj'
        data = (text + ' ET\n').encode()
        objects.append(f'<< /Length {len(data)} >>\nstream\n'.encode() + data + b'endstream')
    objects.append(b'<< /Title (Folio QA Multi-page PDF) /Author (QA) >>')
    pdf = bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets = []
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f'{index} 0 obj\n'.encode() + obj + b'\nendobj\n')
    xref = len(pdf)
    entries = ''.join(f'{position:010d} 00000 n \n' for position in offsets)
    pdf.extend(
        f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n{entries}trailer\n'
        f'<< /Size {len(objects) + 1} /Root 1 0 R /Info {len(objects)} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    )
    target.write_bytes(pdf)


def make_epub(target):
    container = '''<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>'''
    manifest = ''.join(f'<item id="c{n}" href="chapter{n}.xhtml" media-type="application/xhtml+xml"/>' for n in range(1, 4))
    spine = ''.join(f'<itemref idref="c{n}"/>' for n in range(1, 4))
    package = f'''<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:title>Folio QA River Notes</dc:title><dc:creator>QA</dc:creator><dc:language>en</dc:language>
<dc:identifier id="uid">urn:folio-qa:river-notes</dc:identifier></metadata>
<manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>{manifest}</manifest>
<spine toc="ncx">{spine}</spine></package>'''
    points = ''.join(
        f'<navPoint id="p{n}" playOrder="{n}"><navLabel><text>Chapter {n}</text></navLabel><content src="chapter{n}.xhtml"/></navPoint>'
        for n in range(1, 4)
    )
    ncx = f'''<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="urn:folio-qa:river-notes"/></head>
<docTitle><text>Folio QA River Notes</text></docTitle><navMap>{points}</navMap></ncx>'''
    with ZipFile(target, 'w') as book:
        # EPUB 要求首个文件是未压缩的 mimetype。
        book.writestr('mimetype', 'application/epub+zip')
        book.writestr('META-INF/container.xml', container, ZIP_DEFLATED)
        book.writestr('OEBPS/book.opf', package, ZIP_DEFLATED)
        book.writestr('OEBPS/toc.ncx', ncx, ZIP_DEFLATED)
        for n in range(1, 4):
            paragraphs = ''.join(
                f'<p>River notebook, chapter {n}, entry {i}. The river runs beside a narrow lane, past the old mill and a stand of birch trees. The quiet bank is a good place to stop and read.</p>'
                for i in range(1, 19)
            )
            book.writestr(
                f'OEBPS/chapter{n}.xhtml',
                f'<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en"><head><title>Chapter {n}</title></head><body><h1>Chapter {n}</h1>{paragraphs}</body></html>',
                ZIP_DEFLATED,
            )


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    target = parser.parse_args().output
    target.mkdir(parents=True, exist_ok=True)
    make_txt(target / '山林读记.txt')
    make_pdf(target / 'folio-qa-multipage.pdf')
    make_epub(target / 'folio-qa-river.epub')
