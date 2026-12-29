"""After npm run build:pilot: python scripts/rc-pack.py build.zip"""
import sys,zipfile
from pathlib import Path
root=Path('dist')
assert (root/'dev-art/species/trex/bite.png').exists()
assert list((root/'assets').glob('SpriteStage-*.js'))
with zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(root.rglob('*')):
        if not path.is_file():continue
        name=path.relative_to(root).as_posix()
        if name.startswith(('pilot/','assets/stages/')) or name.endswith('.map') or name=='contact2.html':continue
        if name.startswith('assets/characters/') and not (name.count('/')==3 and name.endswith('/rig.json')):continue
        if name.startswith('dev-art/species/') and path.name in ['manifest.json','sheet.png','sheet_p2.png']:continue
        archive.write(path,name)
    archive.writestr('README.txt','다이노 파이터즈 비공개 후보판\n압축을 풀고 index.html이 있는 폴더에서 Python 3으로 실행하세요.\nWindows: py -m http.server 8080 --bind 127.0.0.1\nmacOS/Linux: python3 -m http.server 8080 --bind 127.0.0.1\n브라우저: http://127.0.0.1:8080/  종료: Ctrl+C\n파일을 직접 더블클릭하면 그림을 불러올 수 없습니다.\n1P WASD F/G/H   2P 방향키 J/K/L   Esc 기술표\n'.encode('utf-8-sig'))
