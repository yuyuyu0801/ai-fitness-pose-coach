"""人体关键点角度计算示例（AI 辅助编写）。

这个学习脚本用模拟的二维坐标，计算髋、膝、踝形成的膝关节夹角。
不需要安装额外的 Python 库，不调用摄像头或 AI 接口，也不判断动作是否标准。

直接运行：python knee_angle_demo.py
自定义：  python knee_angle_demo.py --points 0 1 0 0 1 0
依次输入髋部 x、y，膝盖 x、y，脚踝 x、y；三点须处于相同的坐标系和尺度。
"""

import argparse
import math


def joint_angle(hip, knee, ankle):
    """返回以膝盖为顶点的二维夹角，单位为度，范围为 0 到 180。"""
    upper_leg = (hip[0] - knee[0], hip[1] - knee[1])
    lower_leg = (ankle[0] - knee[0], ankle[1] - knee[1])
    upper_length = math.hypot(*upper_leg)
    lower_length = math.hypot(*lower_leg)
    if upper_length == 0 or lower_length == 0:
        raise ValueError("髋部或脚踝不能与膝盖坐标重合，否则无法计算角度。")

    dot_product = upper_leg[0] * lower_leg[0] + upper_leg[1] * lower_leg[1]
    cosine = dot_product / (upper_length * lower_length)
    # 浮点运算可能产生略微超出 [-1, 1] 的结果；限制范围避免 acos 报错。
    cosine = max(-1.0, min(1.0, cosine))
    return math.degrees(math.acos(cosine))


def main():
    parser = argparse.ArgumentParser(description="用模拟坐标计算膝关节夹角")
    parser.add_argument(
        "--points", nargs=6, type=float,
        metavar=("HIP_X", "HIP_Y", "KNEE_X", "KNEE_Y", "ANKLE_X", "ANKLE_Y"),
        help="依次输入髋、膝、踝的二维坐标，不输入时运行内置示例",
    )
    args = parser.parse_args()
    if args.points:
        hx, hy, kx, ky, ax, ay = args.points
        examples = [("自定义坐标", (hx, hy), (kx, ky), (ax, ay))]
    else:
        examples = [
            ("近似伸直的腿", (0, 1), (0, 0), (0, -1)),
            ("弯曲约 90 度的腿", (0, 1), (0, 0), (1, 0)),
        ]
    print("二维膝关节角度计算（示例坐标）")
    for name, hip, knee, ankle in examples:
        try:
            degrees = joint_angle(hip, knee, ankle)
        except ValueError as exc:
            parser.error(str(exc))
        print(f"{name}：髋 {hip}，膝 {knee}，踝 {ankle} → {degrees:.1f}°")
    print("说明：结果仅用于理解二维几何，不能据此判定动作标准或提供医疗建议。")


if __name__ == "__main__":
    main()

