import pathlib, struct
from PIL import Image, ImageDraw, ImageFont
base = pathlib.Path("src-tauri/icons")
base.mkdir(parents=True, exist_ok=True)
def make(size):
    img = Image.new("RGBA", (size,size), (10,15,30,255))
    d = ImageDraw.Draw(img)
    s = size/512
    pts = [(40*s,380*s),(110*s,320*s),(180*s,340*s),(250*s,240*s),(320*s,280*s),(390*s,160*s),(470*s,120*s)]
    d.line(pts, fill=(255,193,7,255), width=max(1,int(14*s)))
    for x,y in pts:
        r=max(1,12*s)
        d.ellipse([x-r,y-r,x+r,y+r], fill=(255,193,7,255), outline=(255,255,255,255), width=max(1,int(2*s)))
    try: f=ImageFont.truetype("DejaVuSans-Bold.ttf", int(180*s))
    except: f=ImageFont.load_default()
    d.text((30*s,300*s),"C", fill=(255,255,255,255), font=f)
    return img
def write_ico(images, out):
    sizes=sorted(images.keys()); entries=[]; datas=[]; off=6+16*len(sizes)
    for sz in sizes:
        img=images[sz].convert("RGBA"); w,h=img.size; px=img.load(); xor=bytearray()
        for y in range(h-1,-1,-1):
            for x in range(w):
                r,g,b,a=px[x,y]; xor.extend([b,g,r,a])
        row=((w+31)//32)*4; andm=bytes(row*h)
        hdr=struct.pack("<IiiHHIIiiII",40,w,h*2,1,32,0,len(xor)+len(andm),0,0,0,0)
        data=hdr+bytes(xor)+andm; entries.append((w,h,len(data),off)); datas.append(data); off+=len(data)
    o=bytearray(); o+=struct.pack("<HHH",0,1,len(sizes))
    for w,h,sz,of in entries: o+=struct.pack("<BBBBHHII",w if w<256 else 0,h if h<256 else 0,0,0,1,32,sz,of)
    for d in datas: o+=d
    pathlib.Path(out).write_bytes(bytes(o)); return len(o)
imgs={s:make(s) for s in [16,32,48,64]}
print("ICO bytes:", write_ico(imgs, base/"icon.ico"))
make(512).save(base/"icon.png")
make(32).save(base/"32x32.png")
make(128).save(base/"128x128.png")
print("done - icon.ico must be 32038 bytes")
