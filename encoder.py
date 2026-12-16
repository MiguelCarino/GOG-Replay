"""Silent encoding, for the local app (or a hosted copy's own page, GOG_REPLAY_ORIGIN). Stream JPEG batches to one FFmpeg process per render."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import secrets
import shutil
import subprocess
import threading
from urllib.parse import urlsplit, parse_qs

slots = threading.BoundedSemaphore(2)
formats = {
    'mp4': ('video/mp4', ['-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart','-f','mp4']),
    'webm': ('video/webm', ['-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','5','-crf','29','-b:v','0','-pix_fmt','yuv420p','-f','webm']),
    'gif': ('image/gif',['-vf','split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1:dither=bayer:bayer_scale=3','-loop','0','-f','gif'])
}
jobs = {}
guard = threading.Lock()


class Render:
    def __init__(self, kind):
        self.kind = kind
        self.folder = TemporaryDirectory(prefix='replay-')
        self.target = Path(self.folder.name) / ('replay.'+kind)
        self.timer = None
        self.key = secrets.token_hex(16)
        self.index = 0
        fps = '10' if kind == 'gif' else '24'
        cmd = ['ffmpeg','-nostdin','-loglevel','error','-protocol_whitelist','pipe','-threads','2',
               '-f','mjpeg','-framerate',fps,'-i','pipe:0','-map','0:v:0','-an','-map_metadata','-1',
               '-filter_threads','2','-threads','4',*formats[kind][1],str(self.target)]
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)

    def cleanup(self):
        if self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait()
        try:
            self.proc.stdin.close()
        except OSError:
            pass
        self.folder.cleanup()
        slots.release()

    def park(self):
        def expire():
            with guard:
                if self.timer is not timer or jobs.pop(self.key, None) is None:
                    return
            self.cleanup()
        timer = threading.Timer(120, expire)
        timer.daemon = True
        with guard:
            jobs[self.key] = self
            self.timer = timer
        timer.start()


# A hosted copy's public address (GOG_REPLAY_ORIGIN, e.g. https://gog.example.org): exports come from its own page
public = os.environ.get('GOG_REPLAY_ORIGIN','').rstrip('/')


def encode(handler):
    url = urlsplit(handler.path)
    port = handler.server.server_port
    host = handler.headers.get('Host','')
    origin = handler.headers.get('Origin')
    local = host in (f'127.0.0.1:{port}',f'localhost:{port}') and origin == 'http://'+host
    hosted = bool(public) and host == urlsplit(public).netloc and origin == public
    if url.path != '/encode' or not (local or hosted):
        return handler.send_error(403)
    args = parse_qs(url.query)
    kind = args.get('type',[''])[0]
    key = args.get('job',[''])[0]
    cancel = args.get('cancel') == ['1']
    size = handler.headers.get('Content-Length','')
    if kind not in formats or not size.isdecimal() or int(size)>160*1024**2:
        return handler.send_error(400)
    if not cancel and (int(size)==0 or handler.headers.get('Content-Type')!='application/x-replay-frames'):
        return handler.send_error(400)
    if not shutil.which('ffmpeg'):
        return handler.send_error(503)
    if key:
        with guard:
            job = jobs.pop(key, None)
            if not job:
                return handler.send_error(410)
            job.timer.cancel()
            job.timer = None
    elif cancel:
        return handler.send_error(400)
    else:
        if not slots.acquire(blocking=False):
            return handler.send_error(429)
        try:
            job = Render(kind)
        except OSError:
            slots.release()
            return handler.send_error(503)
    try:
        if cancel:
            handler.send_response(204)
            handler.end_headers()
            return
        if job.kind != kind or str(job.index) != args.get('batch',['0'])[0]:
            return handler.send_error(409)
        handler.connection.settimeout(90)
        data = handler.rfile.read(int(size))
        if len(data)!=int(size) or not data.startswith(b'\xff\xd8') or not data.endswith(b'\xff\xd9'):
            return handler.send_error(400)
        job.proc.stdin.write(data)
        job.proc.stdin.flush()
        job.index += 1
        if args.get('more') == ['1']:
            token = job.key.encode()
            job.park()
            job = None
            handler.send_response(200)
            handler.send_header('Content-Type','text/plain')
            handler.send_header('Content-Length',str(len(token)))
            handler.send_header('Cache-Control','no-store')
            handler.end_headers()
            handler.wfile.write(token)
            return
        job.proc.stdin.close()
        if job.proc.wait(timeout=140) or not job.target.is_file():
            return handler.send_error(500)
        handler.send_response(200)
        handler.send_header('Content-Type',formats[kind][0])
        handler.send_header('Content-Length',str(job.target.stat().st_size))
        handler.send_header('Cache-Control','no-store')
        handler.end_headers()
        with job.target.open('rb') as source:
            shutil.copyfileobj(source,handler.wfile)
    except subprocess.TimeoutExpired:
        handler.send_error(504)
    except (BrokenPipeError,ConnectionResetError):
        if job and job.proc.poll() not in (0,None):
            handler.send_error(500)
    finally:
        if job:
            job.cleanup()
