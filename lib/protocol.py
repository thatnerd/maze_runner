"""Turn messages from a phone into game actions, and describe the world.

Phones send JSON messages such as {"type": "action", "action": "forward"}.
Each message gets one reply. A phone can only join, steer its own robot and
ask to stop: nothing else is accepted.
"""
from lib import game as games
from lib.game import GameError

ACTIONS = ('forward', 'turn_left', 'turn_right')


class Session:
    """What the server remembers about one connected phone."""

    def __init__(self):
        self.robot_id = None


def _text(value):
    return value if isinstance(value, str) else None


def _robot(game, session):
    if session.robot_id is None:
        raise GameError('Join the maze first.')
    return game.robot(session.robot_id)


def handle(game, session, message):
    """Apply one message from a phone and return the reply (a dict).

    Raises GameError, whose text is safe to show, if the message is not allowed.
    """
    if not isinstance(message, dict):
        raise GameError('Messages must be JSON objects.')
    kind = message.get('type')

    if kind == 'ping':
        t = message.get('t')
        number = isinstance(t, (int, float)) and not isinstance(t, bool)
        return {'type': 'pong', 't': t if number else None}

    if kind == 'join':
        if session.robot_id is not None:
            raise GameError('You have already joined.')
        robot = game.add_robot(_text(message.get('name')),
                               _text(message.get('color')))
        session.robot_id = robot.id
        return {'type': 'joined', 'id': robot.id, 'name': robot.name,
                'color': robot.color, 'maze': game.maze.to_dict(),
                'senses': game.sense(robot.id)}

    robot = _robot(game, session)
    if kind == 'reroll':
        game.reroll(robot.id)
        return {'type': 'identity', 'name': robot.name, 'color': robot.color}
    if kind == 'launch':
        game.launch(robot.id)
        return {'type': 'launched', 'state': robot.state,
                'senses': game.sense(robot.id)}
    if kind == 'stop':
        game.stop(robot.id)
        return {'type': 'stopped', 'state': robot.state}
    if kind == 'action':
        action = message.get('action')
        if action not in ACTIONS:
            raise GameError('That is not a robot command.')
        result = getattr(game, action)(robot.id)
        return {'type': 'result', **result, 'moves': robot.moves}
    raise GameError('Unknown message.')


def leave(game, session):
    """Remove a disconnected phone's robot. Its finishing result stays."""
    if session.robot_id is not None:
        game.remove(session.robot_id)
        session.robot_id = None


def world(game):
    """Everything a screen needs to draw: started robots and the results."""
    robots = [{'id': r.id, 'name': r.name, 'color': r.color,
               'cell': list(r.cell), 'heading': r.heading, 'state': r.state}
              for r in game.robots() if r.state != games.READY]
    return {'type': 'world', 'robots': robots,
            'leaderboard': game.leaderboard()}
