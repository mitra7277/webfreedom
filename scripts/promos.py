from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

root = Path(sys.argv[1]) if len(sys.argv)>1 else Path("dist/store")
root.mkdir(parents=True,exist_ok=True)
shots = Path("test-results")
font_dir = Path("/usr/share/fonts/truetype/dejavu")
def font(size, bold=False):
    path = font_dir / ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")
    return ImageFont.truetype(str(path),size)
def background(size):
    canvas=Image.new("RGB",size,"#0f332b")
    d=ImageDraw.Draw(canvas)
    for y in range(size[1]):
        heat=y/size[1]
        d.line((0,y,size[0],y),fill=(int(17+6*heat),int(57+21*heat),int(46+14*heat)))
    return canvas
def render(name,shot,title,subtitle):
    panel=Image.open(shots / shot).convert("RGB")
    canvas=background((1280,800))
    d=ImageDraw.Draw(canvas)
    for i in range(5):
        d.rounded_rectangle((885+i*35,-78+i*34,1420-i*23,454-i*19),radius=125,outline="#427e67",width=2)
    logo=Image.open("extension/public/icons/icon128.png").convert("RGBA").resize((47,47),Image.Resampling.LANCZOS)
    canvas.paste(logo,(74,61),logo)
    d.text((133,71),"WebFreedom Pro",font=font(24,True),fill="#e5ffed")
    d.multiline_text((75,263),title,font=font(58,True),fill="#f2fff6",spacing=12)
    d.multiline_text((79,480),subtitle,font=font(24),fill="#cdebd7",spacing=10)
    width=round(panel.width*729/panel.height)
    panel=panel.resize((width,729),Image.Resampling.LANCZOS)
    x=805+(350-width)//2
    mask=Image.new("L",panel.size)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,width-1,panel.height-1),radius=14,fill=255)
    d.rounded_rectangle((x-9,27,x+width+8,771),radius=22,fill="#133b30",outline="#60977f",width=2)
    canvas.paste(panel,(x,35),mask)
    canvas.save(root / name, optimize=True)
render("01-workspace.png","overview.png","Your tools.\nOne side panel.","Open reading, notes, developer tools\nand your focus timer in two clicks.")
render("02-page-controls.png","unlock.png","Restore the\nbrowser controls.","Choose which features to restore\non each permitted website.")
render("03-notes.png","notes.png","Capture what\nyou’re reading.","Save notes and web clips with\na link back to the source.")
if (shots / "privacy.png").exists():
    render("04-local-data.png","privacy.png","Your data stays\nwith you.","Review local storage, clear categories,\nor take an encrypted backup.")
tile=background((440,280))
d=ImageDraw.Draw(tile)
logo=Image.open("extension/public/icons/icon128.png").convert("RGBA").resize((60,60),Image.Resampling.LANCZOS)
tile.paste(logo,(30,32),logo)
d.multiline_text((32,114),"WebFreedom Pro",font=font(35,True),fill="#fafffc")
d.multiline_text((34,169),"Read, capture, and focus\nfrom Chrome’s side panel.",font=font(20),fill="#d7f5e2",spacing=5)
tile.save(root / "small-promo-tile.png", optimize=True)
