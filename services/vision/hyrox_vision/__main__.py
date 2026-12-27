"""The box's commands.

    python -m hyrox_vision simulate --url https://your-site --key hvb_...   a pretend visit, no camera needed
    python -m hyrox_vision check config.yaml                                 read the config and say what is wrong with it
    python -m hyrox_vision run config.yaml                                   watch the cameras
    python -m hyrox_vision analyze clip.mp4                                  count what one person does in a video file
"""

from __future__ import annotations

import argparse
import os
import sys


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="hyrox-vision", description="The box in the gym.")
    commands = parser.add_subparsers(dest="command", required=True)

    simulate = commands.add_parser("simulate", help="play a pretend visit against the website")
    simulate.add_argument("--url", default=os.environ.get("HYROX_SITE_URL"), help="the website's address (or HYROX_SITE_URL)")
    simulate.add_argument("--key", default=os.environ.get("HYROX_BOX_KEY"), help="the box's key from the Cameras page (or HYROX_BOX_KEY, which keeps it out of the shell's history)")
    simulate.add_argument("--session", help="only this visit")
    simulate.add_argument("--realtime", action="store_true", help="take as long as a real visit would, to watch it arrive in the app")

    for name, text in (("check", "read a config and report problems"), ("run", "watch the cameras")):
        command = commands.add_parser(name, help=text)
        command.add_argument("config")

    analyze = commands.add_parser("analyze", help="count what the most visible person does in a video file; nothing is sent anywhere")
    analyze.add_argument("video")
    analyze.add_argument("--fps", type=float, default=12.0)
    analyze.add_argument("--mode", default="balanced", choices=("lightweight", "balanced", "performance"))

    args = parser.parse_args(argv)
    if args.command == "simulate":
        if not args.url or not args.key:
            parser.error("simulate needs --url and --key (or HYROX_SITE_URL and HYROX_BOX_KEY)")
        from .simulate import run as simulate_run
        return simulate_run(args.url, args.key, args.session, args.realtime)
    if args.command == "check":
        from .config import ConfigError, load
        try:
            config = load(args.config)
        except ConfigError as problem:
            print(problem, file=sys.stderr)
            return 2
        print(f"{len(config.cameras)} cameras, {len(config.zones)} places. Looks right.")
        return 0
    if args.command == "run":
        from .run import watch
        return watch(args.config)
    from .run import analyze as analyze_video
    return analyze_video(args.video, args.fps, args.mode)


if __name__ == "__main__":
    sys.exit(main())
