import fitz,zxingcpp,sqlite3,sys
from PIL import Image
d=sys.argv[1]
tokens=[x[0] for x in sqlite3.connect(d+'/eventflow.sqlite').execute('select token from tags order by id')]
pdf=fitz.open(d+'/2.pdf')
assert len(pdf)==1154
print(len(pdf))
for n in [0,572,1153]:
 p=pdf[n]
 assert abs(p.rect.width*25.4/72-420)<.01 and abs(p.rect.height*25.4/72-297)<.01
 px=p.get_pixmap(dpi=250)
 im=Image.frombytes('RGB',(px.width,px.height),px.samples)
 found=zxingcpp.read_barcodes(im)
 print(n+1,len(found))
 assert {x.text for x in found}==set(tokens[n*26:n*26+26])
